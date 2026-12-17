/** 画面全体の更新(表示範囲・リサイズ・フレーム描画)をまとめる。 */
import { computePanels, state, view } from './state';
import { rt } from '../runtime.svelte';
import { isNoteMode, settings } from '../settings.svelte';
import { buildRows, resolveView } from './freqmap';
import { buildLevelLut, getCmap } from './colormap';
import { bindAxis, drawAxis, resizeAxis } from './axis';
import { bindOverlay, drawOverlay, resizeOverlay } from './overlay';
import { bindSpectrogram, redrawAll, resizeSpectrogram, scrollBy, setLevelLut, setRows } from './spectrogram';
import { bindGestures } from './gesture';
import { hist, pushFrame } from './history';
import { buildGraph } from './audio';
import { trackLabels } from './labels';
import { refinePeak } from './peak';
import { setReferencePitch } from './notes';
import { clearTuner, updateTuner } from './tuner';
import { ppsDev, requestFull, requestOverlay } from './viewport';
import { clamp } from './util';

const AXIS_FALLBACK_W = 64;
/** これより小さい音しか来ない状態が続いたら「音が流れていない」と案内する */
const SILENT_DB = -110;
const SILENT_MS = 4000;
/** 履歴に溜める列の間隔(秒)。60 フレーム/秒より速い画面では間引く */
const CAPTURE_SEC = 1 / 60 - 0.001;
/** 1 フレームで進める時間の上限(秒)。タブが裏にあった後などに、一度に大きく飛ばない */
const MAX_FRAME_SEC = 0.1;
/** ピーク・無音の確認の間隔(ms) */
const PEAK_MS = 100;
/** 音名ラベルとチューナーの更新間隔(ms) */
const LABEL_MS = 50;
/** 一時停止中に「何秒前」を更新する間隔(ms) */
const BEHIND_MS = 200;

const levelLut = new Uint8ClampedArray(256 * 3);

let host: HTMLElement | null = null;
let axisCol: HTMLElement | null = null;
let rafId = 0;
/** 前のフレームの時刻(requestAnimationFrame の ts) */
let lastFrameTs = 0;
/** 最後に履歴へ列を溜めた時刻(state.clock) */
let lastCaptureClock = -1;

/** 前に true を返してから ms より長くたったときだけ true を返す関数を作る(フレームごとの処理を間引く) */
function throttle(ms: number): (ts: number) => boolean {
  let last = 0;
  return (ts) => {
    if (ts - last <= ms) return false;
    last = ts;
    return true;
  };
}
const peakDue = throttle(PEAK_MS);
const labelDue = throttle(LABEL_MS);
const behindDue = throttle(BEHIND_MS);

export interface EngineElements {
  host: HTMLElement;
  axisCol: HTMLElement;
  spec: HTMLCanvasElement;
  over: HTMLCanvasElement;
  axis: HTMLCanvasElement;
}

/** キャンバスを結びつけて描画を始める。戻り値は後片付け */
export function initEngine(els: EngineElements): () => void {
  host = els.host;
  axisCol = els.axisCol;
  bindSpectrogram(els.spec);
  bindAxis(els.axis);
  bindOverlay(els.over);
  const offGesture = bindGestures(els.over);
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  rebuildColors();
  resize();
  rafId = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(rafId);
    ro.disconnect();
    offGesture();
    host = axisCol = null;
  };
}

/** 対応表の元にした周波数表。これと違う表になったら、対応表が古い */
let rowsFreqs: ArrayLike<number> | null = null;
const currentFreqs = (): Float32Array => (hist.bins ? hist.freqs : state.freqs);

/** 1 ピクセル行ごとの FFT ビン対応を作り直す(表示範囲・解析の並びが変わったとき) */
function rebuildRows(): void {
  if (!state.panelH) return;
  // 履歴があれば履歴の並びで描く(解析を切り替えた直後に履歴を作り直すまでの間も整合する)
  rowsFreqs = currentFreqs();
  setRows(buildRows(view, state.panelH, rowsFreqs));
}

const spanOf = (v: { log: boolean; fmin: number; fmax: number }): number =>
  v.log ? Math.log(v.fmax / v.fmin) : v.fmax - v.fmin;

/** 設定とズームから表示範囲を決め直して、軸・グリッド・対応表を更新する */
export function updateView(): void {
  if (!host) return;
  const base = resolveView({
    log: settings.scale === 'log',
    noteMode: isNoteMode(),
    fminSel: settings.fmin,
    fmaxSel: settings.fmax,
    nyquist: rt.sampleRate / 2,
  });
  state.base = base;
  const w = state.fwin;
  const next = w
    ? { log: base.log, fmin: clamp(w.lo, base.fmin, base.fmax), fmax: clamp(w.hi, base.fmin, base.fmax) }
    : base;
  if (w && next.fmax <= next.fmin * 1.0001) state.fwin = null;
  Object.assign(view, state.fwin ? next : base);
  rt.zoomF = spanOf(base) / spanOf(view);
  rebuildRows();
  drawAxis();
  requestOverlay();
  requestFull();
}

/** 設定の範囲が変わったとき: ズームをやめて、設定どおりの範囲にする */
export function resetFreqWindow(): void {
  state.fwin = null;
  updateView();
}

/** 解析の方式・FFT サイズ・チャンネルの分け方が変わったとき */
export function applyAnalysis(): void {
  state.panels = settings.channels === 'lr' ? 2 : 1;
  computePanels();
  if (!host) return;
  // 取り込み中だけ解析のつなぎと履歴を作り直す(止まっているときは、次の開始で反映する)
  if (state.node) buildGraph();
  rebuildRows();
  drawAxis();
  requestOverlay();
  requestFull();
}

export function applySmooth(): void {
  for (const b of state.bands) b.an.smoothingTimeConstant = settings.smooth;
}

/** 基準ピッチ(A4)が変わったとき */
export function applyReferencePitch(): void {
  setReferencePitch(settings.a4);
  drawAxis();
  requestOverlay();
}

/** dB 範囲や配色が変わったとき: 履歴全体を新しい色で描き直す */
export function rebuildColors(): void {
  if (!host) return;
  buildLevelLut(getCmap(settings.colormap), settings.dbMin, settings.dbMax, levelLut);
  setLevelLut(levelLut);
  redrawAll();
}

function resize(): void {
  if (!host || !axisCol) return;
  const r = host.getBoundingClientRect();
  const d = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round((r.width - 2) * d));
  const h = Math.max(1, Math.round((r.height - 2) * d));
  if (w === state.width && h === state.height && d === state.dpr) return;
  resizeSpectrogram(w, h, d);
  resizeOverlay(w, h);
  resizeAxis(axisCol.clientWidth || AXIS_FALLBACK_W, h, d);
  rt.widthCss = w / d;
  updateView();
  redrawAll();
}

/** 周波数データのピークを探して、読み取り表示とレベルバーに反映する(左右を分けているときは両方から) */
function updatePeak(): void {
  const fr = state.freqs;
  const N = fr.length;
  let peakDb = -Infinity;
  let peakBin = -1;
  let peakCh = 0;
  for (let c = 0; c < state.data.length; c++) {
    const d = state.data[c];
    for (let k = 1; k < N - 1; k++) {
      if (fr[k] < view.fmin) continue;
      if (fr[k] > view.fmax) break;
      if (d[k] > peakDb) {
        peakDb = d[k];
        peakBin = k;
        peakCh = c;
      }
    }
  }
  rt.level = peakBin >= 0 && isFinite(peakDb) ? peakDb : null;
  if (peakBin < 0 || !(peakDb > settings.dbMin)) {
    rt.peak = null;
    return;
  }
  rt.peak = { f: refinePeak(state.data[peakCh], fr, peakBin), db: peakDb };
}

/** 全帯域がほぼ無音の状態が続くかを見る(マイク・画面共有のときだけ) */
function checkSilence(ts: number): void {
  if (!state.live) return;
  let loudest = -Infinity;
  for (const d of state.data) for (let k = 0; k < d.length; k++) if (d[k] > loudest) loudest = d[k];
  if (loudest > SILENT_DB) {
    state.silentSince = ts;
    if (rt.silent) rt.silent = false;
  } else if (!rt.silent && ts - state.silentSince > SILENT_MS) {
    rt.silent = true;
  }
}

/** 音名ラベルのしきい値(dB)。表示の dB 範囲に合わせる */
const labelThreshold = (): number => settings.dbMin + 0.55 * (settings.dbMax - settings.dbMin);

function frame(ts: number): void {
  rafId = requestAnimationFrame(frame);
  const dt = Math.min(MAX_FRAME_SEC, (ts - lastFrameTs) / 1000);
  lastFrameTs = ts;

  flushRedraws();
  if (state.bands.length) {
    captureAudio(dt);
    if (peakDue(ts)) {
      updatePeak();
      checkSilence(ts);
    }
    if (labelDue(ts)) {
      if (settings.labels && !rt.paused) trackLabels(state.data, state.freqs, labelThreshold(), state.clock);
      updateTuner();
    }
    if (!rt.paused) scrollLive(dt);
  } else {
    clearTuner();
  }
  updateBehind(ts);
  expirePinnedHover(ts);
  if (state.dirtyOverlay) {
    state.dirtyOverlay = false;
    drawOverlay();
  }
}

/** 操作や設定変更による描き直しを、フレームごとに 1 回にまとめて行う */
function flushRedraws(): void {
  // 取り込みを始めた直後など、周波数表が変わったのに対応表が古いままのときは作り直す
  // (空の表で作った対応表のままだと、全周波数が同じ 1 本のデータで塗られてしまう)
  if (state.panelH && rowsFreqs !== currentFreqs()) {
    rebuildRows();
    state.dirtyFull = true;
  }
  if (state.dirtyView) {
    state.dirtyView = false;
    updateView();
  }
  if (state.dirtyFull) {
    state.dirtyFull = false;
    redrawAll();
    state.dirtyOverlay = true;
  }
}

/** 解析の結果を読み、時計を進めて、間隔があいていれば履歴に 1 列溜める */
function captureAudio(dt: number): void {
  for (const b of state.bands) {
    b.an.getFloatFrequencyData(b.spectrum);
    state.data[b.ch].set(b.spectrum.subarray(b.k0, b.k1), b.off);
  }
  state.clock += dt;
  if (state.clock - lastCaptureClock >= CAPTURE_SEC) {
    lastCaptureClock = state.clock;
    pushFrame(state.data, state.clock);
  }
}

/** ライブ: 経過時間ぶんだけ、画面を左へ流す */
function scrollLive(dt: number): void {
  const pps = ppsDev();
  state.scrollFrac += dt * pps;
  const n = Math.min(Math.floor(state.scrollFrac), state.width);
  if (n < 1) return;
  state.scrollFrac -= Math.floor(state.scrollFrac);
  state.edgeTime += n / pps;
  scrollBy(n);
  state.dirtyOverlay = true;
}

/** 一時停止中: ライブから何秒前を見ているかを、画面側へ渡す */
function updateBehind(ts: number): void {
  if (!rt.paused) {
    if (rt.behind) rt.behind = 0;
    return;
  }
  if (!behindDue(ts)) return;
  const behind = Math.round(Math.max(0, state.clock - state.edgeTime) * 10) / 10;
  if (behind !== rt.behind) rt.behind = behind;
  // 止めて過去を見ている間も、取り込み中は「何秒前」が増え続けるので、カーソルの読み取りを更新する
  if (state.bands.length && state.hoverX != null) state.dirtyOverlay = true;
}

/** タップで固定した読み取りは、しばらくしたら消す */
function expirePinnedHover(ts: number): void {
  if (!state.hoverUntil || ts <= state.hoverUntil) return;
  state.hoverUntil = 0;
  state.hoverX = state.hoverY = null;
  state.dirtyOverlay = true;
}
