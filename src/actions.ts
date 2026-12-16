/** 画面の操作。ボタン・ショートカット・ドロップが同じ処理を呼ぶ。 */
import { rt } from './runtime.svelte';
import { AXIS_MODES, COLORMAPS, FFT_SIZES, settings } from './settings.svelte';
import { audioGen, ensureCtx, start, startFile, stop } from './engine/audio';
import { imageToWav } from './engine/imagesynth';
import { state, view } from './engine/state';
import { ppsCss, zoomTime } from './engine/viewport';
import { setStatus } from './runtime.svelte';
import { closePopovers } from './popover';
import { savePng } from './engine/png';
import { panWindow, resetZoom, setPaused } from './engine/viewport';

export function togglePause(): void {
  setPaused(!rt.paused);
}

export const goLive = (): void => setPaused(false);

export function toggleStart(): void {
  if (rt.running) stop();
  else void start();
}

export function toggleImmersive(): void {
  rt.immersive = !rt.immersive;
  if (rt.immersive) closePopovers();
}

export const fullscreenSupported = (): boolean => !!document.fullscreenEnabled;

export function toggleFullscreen(): void {
  if (!fullscreenSupported()) return;
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

export const toggleHelp = (): void => {
  rt.helpOpen = !rt.helpOpen;
};

/** list の中で value の dir 個隣(端で止まる) */
function step<T>(list: readonly T[], value: T, dir: 1 | -1): T {
  const i = list.indexOf(value);
  return list[Math.min(list.length - 1, Math.max(0, (i < 0 ? 0 : i) + dir))];
}

export function cycleAxisMode(): void {
  const list = AXIS_MODES.map((m) => m.value);
  settings.axisMode = list[(list.indexOf(settings.axisMode) + 1) % list.length];
}

export function cycleColormap(): void {
  const list = COLORMAPS.map((m) => m.value);
  settings.colormap = list[(list.indexOf(settings.colormap) + 1) % list.length];
}

export function toggleScale(): void {
  if (settings.axisMode === 'hz') settings.scale = settings.scale === 'log' ? 'lin' : 'log';
}

export function stepFft(dir: 1 | -1): void {
  settings.fft = step(FFT_SIZES, settings.fft, dir);
}

/** 時間軸の拡大(+1)・縮小(-1)。ホイールと同じく、ライブ中は右端が基準 */
export function stepZoomTime(dir: 1 | -1): void {
  zoomTime(dir > 0 ? 1.25 : 0.8, null);
}

export const toggleLabels = (): void => {
  settings.labels = !settings.labels;
};
export const toggleHarmonics = (): void => {
  settings.harmonics = !settings.harmonics;
};
export const toggleTuner = (): void => {
  settings.tuner = !settings.tuner;
};
export const toggleChannels = (): void => {
  settings.channels = settings.channels === 'lr' ? 'mix' : 'lr';
};
export const toggleAnalysis = (): void => {
  settings.analysis = settings.analysis === 'cqt' ? 'fft' : 'cqt';
};

export { savePng, resetZoom, panWindow };

/** 画像を、いま見えている範囲の上に絵が載るような音にして再生する(イースターエッグ) */
async function playImage(img: File): Promise<void> {
  stop();
  const my = audioGen();
  setStatus('画像を音にしています…');
  try {
    const ctx = await ensureCtx();
    const wav = await imageToWav({
      file: img,
      view: { ...view },
      sampleRate: ctx.sampleRate,
      panelHeightCss: state.panelH / state.dpr,
      pxPerSec: ppsCss(),
    });
    // 変換している間に、停止や別の開始があったら、作った音は使わない
    if (my !== audioGen()) return;
    settings.source = 'file';
    await startFile(wav);
  } catch (e) {
    if (my !== audioGen()) return;
    setStatus((e as Error).message || '画像を音にできませんでした', true);
  }
}

export function openFile(f: File): void {
  if (f.type.startsWith('image/')) {
    void playImage(f);
    return;
  }
  settings.source = 'file';
  void startFile(f);
}
