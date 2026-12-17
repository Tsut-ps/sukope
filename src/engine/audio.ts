/** 音声入力(入力デバイス / 画面共有 / ファイル)の取得と解析ノードの接続。 */
import { state, type Band } from './state';
import { ensureLayout } from './history';
import { buildLayout } from './layout';
import { rt, setStatus, ui } from '../runtime.svelte';
import { settings, type SourceKind } from '../settings.svelte';
import { cleanDeviceName } from './format';

/** 音程検出用の時間波形のサイズ(サンプル数) */
const PITCH_FFT = 4096;

/** つなぎを外す。すでに外れていたときの例外は無視する(to を省くと、出力をすべて外す) */
function safeDisconnect(node: AudioNode | null | undefined, to?: AudioNode): void {
  try {
    if (to) node?.disconnect(to);
    else node?.disconnect();
  } catch {
    /* すでに切断済み */
  }
}

/** 例外の name(DOMException の種類)。無ければ undefined */
const errName = (e: unknown): string | undefined => (e as { name?: string } | null)?.name;

export async function ensureCtx(): Promise<AudioContext> {
  if (!state.ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    state.ctx = new Ctor({ latencyHint: 'interactive' });
  }
  await state.ctx.resume();
  return state.ctx;
}

/** 解析のつなぎ(Analyser 群)を、いまの設定で作り直す。ビン数や左右の分け方が変わっても履歴は残す */
export function buildGraph(): void {
  const ctx = state.ctx;
  const node = state.node;
  if (!ctx || !node) return;
  teardownAnalysers();
  const layout = buildLayout(settings.analysis, settings.fft, ctx.sampleRate);
  const chs = settings.channels === 'lr' ? 2 : 1;
  let splitter: ChannelSplitterNode | null = null;
  if (chs === 2) {
    // モノラルの入力でも左右に同じ音が出るよう、いったん 2ch にそろえてから分ける
    const up = ctx.createGain();
    up.channelCount = 2;
    up.channelCountMode = 'explicit';
    up.channelInterpretation = 'speakers';
    splitter = ctx.createChannelSplitter(2);
    node.connect(up);
    up.connect(splitter);
    state.chain = [up, splitter];
  }
  const bands: Band[] = [];
  for (let c = 0; c < chs; c++) {
    for (const spec of layout.specs) {
      const an = ctx.createAnalyser();
      an.fftSize = spec.fft;
      an.smoothingTimeConstant = settings.smooth;
      if (splitter) splitter.connect(an, c);
      else node.connect(an);
      bands.push({
        an,
        spectrum: new Float32Array(an.frequencyBinCount) as Float32Array<ArrayBuffer>,
        ch: c,
        k0: spec.k0,
        k1: spec.k1,
        off: spec.off,
        src: splitter ?? node,
      });
    }
  }
  state.bands = bands;
  state.freqs = layout.freqs;
  state.data = Array.from({ length: chs }, () => new Float32Array(layout.freqs.length));
  ensureLayout(layout.freqs, chs);
  if (!state.pitchAn) {
    state.pitchAn = ctx.createAnalyser();
    state.pitchAn.fftSize = PITCH_FFT;
    state.pitchBuf = new Float32Array(PITCH_FFT);
    node.connect(state.pitchAn);
  }
}

function teardownAnalysers(): void {
  for (const b of state.bands) safeDisconnect(b.src, b.an);
  for (const n of state.chain) safeDisconnect(n);
  // 引数なしの disconnect は出力をすべて外してしまう(再生音のモニターも)ので、挟んだノードだけを外す
  if (state.chain[0]) safeDisconnect(state.node, state.chain[0]);
  state.chain = [];
  state.bands = [];
}

interface SourceInfo {
  /** 音をスピーカーにも出すか(ファイルの再生) */
  monitor: boolean;
  /** 音が流れ続けるはずの入力か(無音の案内を出す) */
  live: boolean;
  /** 状態の表示に使う名前 */
  label: string;
}

/** 入力のノードを解析につないで、取り込みを始めた状態にする */
function connectGraph(node: AudioNode, { monitor, live, label }: SourceInfo): void {
  const ctx = state.ctx;
  if (!ctx) return;
  if (monitor) node.connect(ctx.destination);
  state.node = node;
  buildGraph();
  state.live = live;
  state.silentSince = performance.now();
  state.scrollFrac = 0;
  rt.sampleRate = ctx.sampleRate;
  rt.running = true;
  rt.silent = false;
  rt.everStarted = true;
  setStatus(`${label} / ${ctx.sampleRate} Hz`);
}

/**
 * 開始の依頼の番号。停止や次の開始のたびに増やす。
 * 許可の確認などを待っている間に番号が変わったら、その依頼は古いので、取れた入力は捨てる
 */
let requestId = 0;
export const currentRequest = (): number => requestId;

const stopTracks = (s: MediaStream): void => s.getTracks().forEach((t) => t.stop());

export function stop(): void {
  requestId++;
  if (state.stream) stopTracks(state.stream);
  state.stream = null;
  teardownAnalysers();
  safeDisconnect(state.node);
  safeDisconnect(state.pitchAn);
  state.pitchAn = null;
  const p = rt.player;
  if (p) {
    p.pause();
    p.removeAttribute('src');
    p.load();
    rt.player = null;
  }
  if (state.url) {
    URL.revokeObjectURL(state.url);
    state.url = null;
  }
  state.node = null;
  state.live = false;
  rt.running = false;
  rt.silent = false;
  rt.level = null;
  rt.peak = null;
  rt.pitch = null;
  setStatus('停止中');
}

function errText(e: unknown, mode: SourceKind): string {
  const name = errName(e);
  // 画面共有は、選択画面でキャンセルしたときも NotAllowedError になり、拒否と区別できない
  if (name === 'NotAllowedError' && mode === 'display') return '共有がキャンセルされたか、許可されませんでした';
  if (name === 'NotAllowedError') return '許可されませんでした(ブラウザの権限設定を確認してください)';
  if (name === 'NotFoundError') return '入力デバイスが見つかりません';
  if (name === 'NotReadableError') return 'デバイスを使用できません(他のアプリが占有している可能性)';
  return (e as { message?: string } | null)?.message || name || String(e);
}

export async function listDevices(): Promise<void> {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  // 'default'(既定)と、Windows の Chrome が足す 'communications'(既定の通信デバイス)は、実際のデバイスと重なるので除く
  rt.devices = devs
    .filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications')
    .map((d, i) => ({ id: d.deviceId, label: cleanDeviceName(d.label) || `入力 ${i + 1}` }));
  // 権限が出る前は ID が空のことがある。ID が分かっていて、保存した入力が無くなっているときだけ既定に戻す
  if (settings.deviceId && rt.devices.some((d) => d.id) && !rt.devices.some((d) => d.id === settings.deviceId)) {
    settings.deviceId = '';
  }
}

/** 加工なしで取り込む(ループバックの音を変えないため) */
const RAW_AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

async function openInput(): Promise<MediaStream> {
  const audio: MediaTrackConstraints = { ...RAW_AUDIO };
  if (settings.deviceId) audio.deviceId = { exact: settings.deviceId };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio });
  } catch (e) {
    // 保存していたデバイスが無いときは、既定の入力でやり直す
    if (settings.deviceId && errName(e) === 'OverconstrainedError') {
      settings.deviceId = '';
      return navigator.mediaDevices.getUserMedia({ audio: RAW_AUDIO });
    }
    throw e;
  }
}

async function startDevice(ctx: AudioContext, request: number): Promise<void> {
  const stream = await openInput();
  if (request !== requestId) {
    stopTracks(stream);
    return;
  }
  state.stream = stream;
  // デバイスが抜かれたなどで入力が終わったら、取り込みを止める
  stream.getAudioTracks().forEach((t) =>
    t.addEventListener('ended', () => {
      if (state.stream !== stream) return;
      stop();
      setStatus('入力デバイスが切断されました', true);
    }),
  );
  const label = cleanDeviceName(stream.getAudioTracks()[0]?.label ?? '') || 'デバイス';
  connectGraph(ctx.createMediaStreamSource(stream), { monitor: false, live: true, label: `入力: ${label}` });
  void listDevices();
}

async function startDisplay(ctx: AudioContext, request: number): Promise<void> {
  const options = { video: true, systemAudio: 'include', audio: RAW_AUDIO } as DisplayMediaStreamOptions;
  const stream = await navigator.mediaDevices.getDisplayMedia(options);
  if (request !== requestId) {
    stopTracks(stream);
    return;
  }
  const audioTracks = stream.getAudioTracks();
  if (!audioTracks.length) {
    stopTracks(stream);
    setStatus('音声が共有されていません。共有ダイアログで「タブの音声も共有」(またはシステム音声)にチェックしてください', true);
    return;
  }
  state.stream = stream;
  stream.getTracks().forEach((t) =>
    t.addEventListener('ended', () => {
      if (state.stream === stream) stop();
    }),
  );
  connectGraph(ctx.createMediaStreamSource(new MediaStream(audioTracks)), {
    monitor: false,
    live: true,
    label: '共有された音声',
  });
}

export async function startFile(file: File): Promise<void> {
  stop();
  const request = requestId;
  const ctx = await ensureCtx();
  if (request !== requestId) return;
  state.file = file;
  state.url = URL.createObjectURL(file);
  const a = document.createElement('audio');
  a.controls = true;
  a.src = state.url;
  rt.player = a;
  rt.fileName = file.name;
  connectGraph(ctx.createMediaElementSource(a), { monitor: true, live: false, label: `ファイル: ${file.name}` });
  try {
    await a.play();
  } catch {
    if (request === requestId) setStatus('再生ボタンを押してください');
  }
}

export async function start(): Promise<void> {
  stop();
  const request = requestId;
  const mode = settings.source;
  if (mode === 'file') {
    if (state.file) return startFile(state.file);
    ui.pickFile();
    return;
  }
  if (!navigator.mediaDevices) {
    setStatus('このページは HTTPS または localhost で開いてください', true);
    return;
  }
  try {
    const ctx = await ensureCtx();
    if (request !== requestId) return;
    if (mode === 'device') await startDevice(ctx, request);
    else await startDisplay(ctx, request);
  } catch (e) {
    // 待っている間に停止や次の開始があったら、その後の状態を消さない
    if (request !== requestId) return;
    stop();
    setStatus(errText(e, mode), true);
  }
}
