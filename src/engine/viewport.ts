/** 表示窓(時間と周波数)の計算と操作。ズーム・移動・ライブへの復帰。DOM には触れない。 */
import { rt } from '../runtime.svelte';
import { BASE_PPS, ZOOM_MAX, ZOOM_MIN, settings } from '../settings.svelte';
import { hist, oldestTime } from './history';
import { panelAt, state } from './state';
import type { View } from './freqmap';
import { clamp } from './util';

export const ppsCss = (): number => BASE_PPS * settings.zoom;
/** 1 秒あたりのデバイスピクセル数 */
export const ppsDev = (): number => ppsCss() * state.dpr;
/** 画面に入る時間(秒) */
export const windowSec = (): number => state.width / ppsDev();
/** 横位置 x(デバイスピクセル)の時刻。たくさん求めるときは、pps(1 秒あたりのデバイスピクセル数)を渡す */
export const timeAtX = (x: number, pps = ppsDev()): number => state.edgeTime - (state.width - 1 - x) / pps;
/** 時刻 t の横位置(デバイスピクセル)。timeAtX の逆 */
export const xAtTime = (t: number, pps = ppsDev()): number => state.width - 1 - (state.edgeTime - t) * pps;

export const requestFull = (): void => {
  state.dirtyFull = true;
};
export const requestOverlay = (): void => {
  state.dirtyOverlay = true;
};
export const requestView = (): void => {
  state.dirtyView = true;
};

/** 右端の時刻の許される範囲: 最も古い履歴 〜 最新 */
function clampEdge(): void {
  const hi = state.clock;
  let lo = hist.count ? oldestTime() + 0.25 * windowSec() : hi;
  if (lo > hi) lo = hi;
  state.edgeTime = clamp(state.edgeTime, lo, hi);
}

/** 表示を止める / ライブに戻す */
export function setPaused(p: boolean): void {
  if (p === rt.paused) return;
  rt.paused = p;
  if (!p) {
    state.edgeTime = state.clock;
    state.scrollFrac = 0;
    rt.behind = 0;
    requestFull();
  }
  requestOverlay();
}

/** 内容を dx(デバイスピクセル)だけ右へ引っ張る = 過去へ。ライブ中に過去へ動かすと一時停止する */
export function panTime(dx: number): void {
  if (!dx) return;
  const before = state.edgeTime;
  const keep = rt.paused;
  state.edgeTime -= dx / ppsDev();
  if (!keep) {
    // ライブ中は、実際に過去へ動くときだけ止める
    rt.paused = true;
    clampEdge();
    if (state.edgeTime >= before) {
      rt.paused = false;
      state.edgeTime = before;
      return;
    }
  } else clampEdge();
  requestFull();
}

/** 画面幅の frac 倍だけ、未来(+)または過去(-)へ動かす */
export function panWindow(frac: number): void {
  panTime(-frac * state.width);
}

/** 時間軸のズーム。ライブ中は右端(いま)、止まっているときは anchorX の位置を基準にする */
export function zoomTime(factor: number, anchorX: number | null): void {
  const z1 = clamp(settings.zoom * factor, ZOOM_MIN, ZOOM_MAX);
  if (z1 === settings.zoom) return;
  const W = state.width;
  const follow = !rt.paused;
  const ax = follow || anchorX == null ? W - 1 : clamp(anchorX, 0, W - 1);
  const tA = timeAtX(ax);
  settings.zoom = z1;
  state.edgeTime = tA + (W - 1 - ax) / ppsDev();
  if (!follow) clampEdge();
  requestFull();
}

/** 周波数ズームの最も狭い範囲(対数軸では周波数の比 1.2 倍、線形軸では 40 Hz) */
const MIN_SPAN_LOG = Math.log(1.2);
const MIN_SPAN_HZ = 40;

const axisOf = (v: View, hz: number): number => (v.log ? Math.log(hz) : hz);
const hzOf = (v: View, u: number): number => (v.log ? Math.exp(u) : u);

function setWindow(lo: number, hi: number): void {
  const b = state.base;
  const full = lo <= b.fmin * 1.000001 && hi >= b.fmax * 0.999999;
  state.fwin = full ? null : { lo: Math.max(lo, b.fmin), hi: Math.min(hi, b.fmax) };
  requestView();
}

/**
 * いまの(まだ描画に反映されていないものを含む)周波数の表示窓を、軸の単位(対数軸では log(Hz))で表す。
 * min〜max が設定の範囲(ズーム前)、lo〜lo + span が表示窓
 */
function windowOnAxis(): { min: number; max: number; lo: number; span: number } {
  const b = state.base;
  const w = state.fwin ?? { lo: b.fmin, hi: b.fmax };
  const lo = axisOf(b, w.lo);
  return { min: axisOf(b, b.fmin), max: axisOf(b, b.fmax), lo, span: axisOf(b, w.hi) - lo };
}

/** 軸の単位で lo〜lo + span を、表示窓にする */
const setWindowOnAxis = (lo: number, span: number): void => setWindow(hzOf(state.base, lo), hzOf(state.base, lo + span));

/** 画面上の y(デバイスピクセル)を、その段の中の位置にする */
const localY = (y: number): number => panelAt(y).ly;

/** 周波数軸のズーム。anchorY(デバイスピクセル、上端が 0)の位置が動かないようにする */
export function zoomFreq(factor: number, anchorY: number | null): void {
  const { min, max, lo, span } = windowOnAxis();
  const minSpan = Math.min(state.base.log ? MIN_SPAN_LOG : MIN_SPAN_HZ, max - min);
  const nextSpan = clamp(span / factor, minSpan, max - min);
  if (Math.abs(nextSpan - span) < 1e-9) return;
  // 基準の位置(下端 0 〜 上端 1)
  const a = anchorY == null || !state.panelH ? 0.5 : 1 - clamp(localY(anchorY) / state.panelH, 0, 1);
  setWindowOnAxis(clamp(lo + a * (span - nextSpan), min, max - nextSpan), nextSpan);
}

/** 内容を dy(デバイスピクセル)だけ下へ引っ張る = 高い周波数へ */
export function panFreq(dy: number): void {
  if (!state.fwin || !state.panelH) return;
  const { min, max, lo, span } = windowOnAxis();
  setWindowOnAxis(clamp(lo + (dy / state.panelH) * span, min, max - span), span);
}

/** ズームを戻す(時間・周波数とも)。ライブか一時停止かは変えない */
export function resetZoom(): void {
  settings.zoom = 1;
  state.fwin = null;
  if (rt.paused) clampEdge();
  requestView();
  requestFull();
}
