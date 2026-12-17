/** スペクトログラム上の操作: カーソル/タップの読み取り、ズーム、移動、ピンチ。 */
import { rt } from '../runtime.svelte';
import { settings } from '../settings.svelte';
import { panelAt, state, view } from './state';
import { freqAt, yOf } from './freqmap';
import { panFreq, panTime, requestOverlay, resetZoom, zoomFreq, zoomTime } from './viewport';

/** この距離(CSS px)動かすまでは、タップとして扱う */
const DRAG_START = 4;
/** これより長く押していたら、タップとして扱わない(ms) */
const TAP_MS = 400;
const DOUBLE_TAP_MS = 350;
/** 2 回のタップを、ダブルタップとみなす距離(CSS px) */
const DOUBLE_TAP_DIST = 30;
const PIN_SHOW_MS = 5000;
/** クリックからダブルクリックまでの、OS の設定でありうる最大の間隔 */
const PIN_UNDO_MS = 1000;
/** 倍音マーカーの基音の線から、この距離(CSS px)以内をクリックしたら解除する */
const PIN_HIT = 8;
/** ピンチで、指の間隔が小さすぎるときの下駄(CSS px)。縦だけ・横だけ動かしたときに片方が暴れないように */
const PINCH_FLOOR = 40;
/** ホイールの量 1 あたりのズームの強さ(ふつうのホイール / トラックパッドのピンチ・Ctrl+ホイール) */
const WHEEL_ZOOM = 0.002;
const PINCH_WHEEL_ZOOM = 0.01;
/** ホイールの量が行単位・ページ単位で届いたときの、ピクセルへの換算 */
const WHEEL_LINE_PX = 16;
const WHEEL_PAGE_PX = 400;

interface Point {
  x: number;
  y: number;
}
/** 1 本指(またはマウス)で押している間の情報 */
interface Drag {
  id: number;
  startX: number;
  startY: number;
  /** DRAG_START より動かしたか(動かしていなければタップ) */
  moved: boolean;
  startT: number;
}
/** 2 本指の間隔と中点(client 座標) */
interface PinchMetrics {
  dx: number;
  dy: number;
  mx: number;
  my: number;
}

let canvas!: HTMLCanvasElement;
/** 押している指(またはマウスのボタン)ごとの、直前の位置(client 座標) */
const pointers = new Map<number, Point>();
let drag: Drag | null = null;
let pinchPrev: PinchMetrics | null = null;
let pinchRaf = 0;
let lastTap = { t: 0, x: 0, y: 0 };
/** マウスで、動かさずに左ボタンを離した直後か */
let mouseTap = false;
/** クリックで基音を動かす前の値(ダブルクリックだったら戻す) */
let pinUndo: { f: number | null; t: number } | null = null;

/** client 座標 1 px あたりの、キャンバスのデバイスピクセル数 */
function deviceScale(): { sx: number; sy: number; r: DOMRect } {
  const r = canvas.getBoundingClientRect();
  return { sx: canvas.width / r.width, sy: canvas.height / r.height, r };
}

/** client 座標を、キャンバス上の位置(デバイスピクセル)にする */
function toDevice(cx: number, cy: number): Point {
  const { sx, sy, r } = deviceScale();
  return { x: (cx - r.left) * sx, y: (cy - r.top) * sy };
}

function setHover(cx: number, cy: number): void {
  const p = toDevice(cx, cy);
  state.hoverX = p.x;
  state.hoverY = p.y;
  requestOverlay();
}

function clearHover(): void {
  if (state.hoverX == null) return;
  state.hoverX = state.hoverY = null;
  state.hoverUntil = 0;
  rt.hover = null;
  requestOverlay();
}

/** 倍音マーカーの基音をクリック/タップした高さにする。固定済みの線の近くなら解除 */
function pinAt(cx: number, cy: number): void {
  if (!settings.harmonics) return;
  const { ly } = panelAt(toDevice(cx, cy).y);
  if (state.pinF != null) {
    const pinY = yOf(view, state.panelH, state.pinF);
    if (Math.abs(pinY - ly) < PIN_HIT * state.dpr) {
      state.pinF = null;
      requestOverlay();
      return;
    }
  }
  state.pinF = freqAt(view, 1 - ly / state.panelH);
  requestOverlay();
}

function pinchMetrics(): PinchMetrics {
  const [a, b] = [...pointers.values()];
  return {
    dx: Math.max(PINCH_FLOOR, Math.abs(a.x - b.x)),
    dy: Math.max(PINCH_FLOOR, Math.abs(a.y - b.y)),
    mx: (a.x + b.x) / 2,
    my: (a.y + b.y) / 2,
  };
}

/** ピンチ: 指の間隔の変化でズームし、中点の移動で動かす */
function applyPinch(): void {
  pinchRaf = 0;
  if (pointers.size !== 2 || !pinchPrev) return;
  const { sx, sy } = deviceScale();
  const cur = pinchMetrics();
  const mid = toDevice(cur.mx, cur.my);
  zoomTime(cur.dx / pinchPrev.dx, mid.x);
  zoomFreq(cur.dy / pinchPrev.dy, mid.y);
  // 中点の移動は、指全体を動かしたぶんだけ
  panTime((cur.mx - pinchPrev.mx) * sx);
  panFreq((cur.my - pinchPrev.my) * sy);
  pinchPrev = cur;
}

function onPointerDown(e: PointerEvent): void {
  if (e.pointerType === 'mouse' && e.button > 1) return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false, startT: performance.now() };
  } else if (pointers.size === 2) {
    drag = null;
    pinchPrev = pinchMetrics();
    clearHover();
  }
  if (e.pointerType === 'mouse') e.preventDefault();
}

function onPointerMove(e: PointerEvent): void {
  const p = pointers.get(e.pointerId);
  if (!p) {
    if (e.pointerType === 'mouse') setHover(e.clientX, e.clientY);
    return;
  }
  if (pointers.size === 2 && pinchPrev) {
    // 2 本指の座標は別々のイベントで届くので、1 フレームに 1 回、両方そろった時点で処理する
    p.x = e.clientX;
    p.y = e.clientY;
    if (!pinchRaf) pinchRaf = requestAnimationFrame(applyPinch);
    return;
  }
  if (!drag || drag.id !== e.pointerId) return;
  if (!drag.moved) {
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_START) return;
    drag.moved = true;
    canvas.classList.add('grabbing');
    clearHover();
  }
  const { sx, sy } = deviceScale();
  panTime((e.clientX - p.x) * sx);
  panFreq((e.clientY - p.y) * sy);
  p.x = e.clientX;
  p.y = e.clientY;
}

function onPointerEnd(e: PointerEvent): void {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchPrev = null;
  const ended = drag && drag.id === e.pointerId ? drag : null;
  if (ended) drag = null;
  canvas.classList.remove('grabbing');
  if (!ended || ended.moved || e.type === 'pointercancel') {
    if (e.pointerType === 'mouse') mouseTap = false;
    return;
  }
  // マウスで動かさずに離したら、続く click で基音を置く(何回目のクリックかは click でしか分からない)
  if (e.pointerType === 'mouse') mouseTap = e.button === 0;
  else onTap(e, ended);
}

/** タップ: 読み取りを固定して表示する。続けてもう一度タップすると、ズームを戻す */
function onTap(e: PointerEvent, ended: Drag): void {
  const now = performance.now();
  if (now - ended.startT > TAP_MS) return;
  const isDouble =
    now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < DOUBLE_TAP_DIST;
  if (isDouble) {
    lastTap.t = 0;
    resetZoom();
    return;
  }
  lastTap = { t: now, x: e.clientX, y: e.clientY };
  pinAt(e.clientX, e.clientY);
  setHover(e.clientX, e.clientY);
  state.hoverUntil = now + PIN_SHOW_MS;
}

function onPointerLeave(e: PointerEvent): void {
  if (e.pointerType === 'mouse') clearHover();
}

function onClick(e: MouseEvent): void {
  if (!mouseTap) return;
  mouseTap = false;
  // ダブルクリックの 2 回目は、ズームを戻す操作なので基音を変えない
  if (e.detail > 1) return;
  pinUndo = { f: state.pinF, t: e.timeStamp };
  pinAt(e.clientX, e.clientY);
}

function onDblClick(e: MouseEvent): void {
  // 1 回目のクリックで動かした基音を、元に戻す
  if (pinUndo && e.timeStamp - pinUndo.t < PIN_UNDO_MS) {
    state.pinF = pinUndo.f;
    requestOverlay();
  }
  pinUndo = null;
  resetZoom();
}

/** ホイールの量 1 が、何ピクセルにあたるか */
function wheelUnitPx(e: WheelEvent): number {
  if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) return WHEEL_LINE_PX;
  if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) return WHEEL_PAGE_PX;
  return 1;
}

function onWheel(e: WheelEvent): void {
  e.preventDefault();
  const unit = wheelUnitPx(e);
  const dx = e.deltaX * unit;
  const dy = e.deltaY * unit;
  const anchor = toDevice(e.clientX, e.clientY);
  if (e.ctrlKey) {
    // トラックパッドのピンチ、または Ctrl+ホイール: 両方の軸
    const f = Math.exp(-dy * PINCH_WHEEL_ZOOM);
    zoomTime(f, anchor.x);
    zoomFreq(f, anchor.y);
  } else if (e.shiftKey) {
    // 横方向のスクロールとして届くことがあるので、大きいほうを使う
    zoomFreq(Math.exp(-(dy || dx) * WHEEL_ZOOM), anchor.y);
  } else if (Math.abs(dx) > Math.abs(dy)) {
    // 横スクロール: 右 = 新しいほう
    panTime(-dx * state.dpr);
  } else {
    zoomTime(Math.exp(-dy * WHEEL_ZOOM), anchor.x);
  }
}

/** キャンバスに操作を結びつける。戻り値は後片付け */
export function bindGestures(target: HTMLCanvasElement): () => void {
  canvas = target;
  pointers.clear();
  drag = pinchPrev = pinUndo = null;
  mouseTap = false;
  const ac = new AbortController();
  const on = <K extends keyof HTMLElementEventMap>(
    type: K,
    fn: (e: HTMLElementEventMap[K]) => void,
    options: AddEventListenerOptions = {},
  ): void => canvas.addEventListener(type, fn, { ...options, signal: ac.signal });
  on('pointerdown', onPointerDown);
  on('pointermove', onPointerMove);
  on('pointerup', onPointerEnd);
  on('pointercancel', onPointerEnd);
  on('pointerleave', onPointerLeave);
  on('click', onClick);
  on('dblclick', onDblClick);
  // ページのスクロールやブラウザのズームを止めるので、passive にしない
  on('wheel', onWheel, { passive: false });
  return () => {
    ac.abort();
    cancelAnimationFrame(pinchRaf);
    pinchRaf = 0;
  };
}
