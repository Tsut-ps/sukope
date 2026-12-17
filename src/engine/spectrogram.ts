/** スペクトログラムの描画。履歴(リングバッファ)から、いまの表示窓・配色で画素を作る。 */
import { ctx2d } from './dom';
import { computePanels, panelAt, state } from './state';
import { channelOfPanel, hist, firstAfter, phys, timeAt } from './history';
import { levelToDb } from './colormap';
import type { RowMap } from './freqmap';
import { ppsDev, timeAtX } from './viewport';

export let specCanvas!: HTMLCanvasElement;
let sctx!: CanvasRenderingContext2D;

export function bindSpectrogram(canvas: HTMLCanvasElement): void {
  specCanvas = canvas;
  sctx = ctx2d(canvas);
}

/** 前後の列がこれより離れていたら、データなし(黒)として扱う */
const GAP_SEC = 0.35;

let rows: RowMap | null = null;
/** 履歴レベル → 画素の色(RGBA を 1 画素 32bit にまとめたもの。リトルエンディアン) */
const levelColors = new Uint32Array(256);
/** 1 列ぶんのレベル(ピクセル行ごと) */
let colLv = new Uint8Array(0);
/** 複数の列の最大値を入れる作業用の列 */
let maxCol = new Uint8Array(0);
/** 描く画素を入れる作業用の領域 */
let pixelBuf = new ArrayBuffer(0);
/** select() が選んだ列(配列と先頭位置) */
let selData: Uint8Array = maxCol;
let selOff = 0;

export function setRows(r: RowMap): void {
  rows = r;
}

export function setLevelLut(lut: Uint8ClampedArray): void {
  for (let q = 0; q < 256; q++) levelColors[q] = (255 << 24) | (lut[q * 3 + 2] << 16) | (lut[q * 3 + 1] << 8) | lut[q * 3];
}

export function resizeSpectrogram(w: number, h: number, dpr: number): void {
  state.dpr = dpr;
  state.width = w;
  state.height = h;
  computePanels();
  specCanvas.width = w;
  specCanvas.height = h;
}

/** 時刻 t を中心に前後 half 秒にある列を選ぶ。複数あれば最大値、無ければ最も近い列。データが無ければ false */
function select(t: number, half: number): boolean {
  const n = hist.count;
  if (!n) return false;
  const stride = hist.stride;
  const a = firstAfter(t - half);
  const b = firstAfter(t + half);
  if (b - a === 1) {
    selData = hist.data;
    selOff = phys(a) * stride;
    return true;
  }
  if (b - a > 1) {
    if (maxCol.length !== stride) maxCol = new Uint8Array(stride);
    else maxCol.fill(0);
    for (let i = a; i < b; i++) {
      const o = phys(i) * stride;
      for (let k = 0; k < stride; k++) if (hist.data[o + k] > maxCol[k]) maxCol[k] = hist.data[o + k];
    }
    selData = maxCol;
    selOff = 0;
    return true;
  }
  let best = -1;
  let bestDist = GAP_SEC;
  if (a - 1 >= 0) {
    const d = t - timeAt(a - 1);
    if (d <= bestDist) {
      best = a - 1;
      bestDist = d;
    }
  }
  if (a < n && timeAt(a) - t < bestDist) best = a;
  if (best < 0) return false;
  selData = hist.data;
  selOff = phys(best) * stride;
  return true;
}

/** 選んだ列のチャンネル(chOff = チャンネル * ビン数)から、ピクセル行 y のレベル(1〜255)を求める */
function rowLevel(y: number, chOff: number): number {
  const { lo, hi, fr } = rows!;
  const s = selData;
  const o = selOff + chOff;
  const h = hi[y];
  if (h < 0) {
    const k = lo[y];
    const a = s[o + k];
    const b = s[o + Math.min(k + 1, hist.bins - 1)];
    return (a + (b - a) * fr[y] + 0.5) | 0;
  }
  let m = 0;
  for (let k = lo[y]; k <= h; k++) if (s[o + k] > m) m = s[o + k];
  return m;
}

/** 横位置 [x0, x1) を描く */
function paint(x0: number, x1: number): void {
  const H = state.height;
  const w = x1 - x0;
  if (w <= 0 || !rows || !H) return;
  const P = state.panels;
  const ph = state.panelH;
  const pitch = ph + state.gap;
  const need = w * H * 4;
  if (pixelBuf.byteLength < need) pixelBuf = new ArrayBuffer(need);
  const px32 = new Uint32Array(pixelBuf, 0, w * H);
  if (colLv.length !== P * ph) colLv = new Uint8Array(P * ph);
  const pps = ppsDev();
  const half = 0.5 / pps;
  const black = levelColors[0];
  // 同じ履歴列を使う横位置が続くときは、行ごとのレベルを使い回す
  let prevKey = -1;
  for (let x = x0; x < x1; x++) {
    const o = x - x0;
    if (!select(timeAtX(x, pps), half)) {
      for (let y = 0; y < H; y++) px32[y * w + o] = black;
      prevKey = -1;
      continue;
    }
    // 複数列の最大値(作業用の配列)は毎回中身が違うので、使い回さない
    const key = selData === hist.data ? selOff : -2;
    if (key < 0 || key !== prevKey) {
      for (let p = 0; p < P; p++) {
        const chOff = channelOfPanel(p) * hist.bins;
        for (let y = 0; y < ph; y++) colLv[p * ph + y] = rowLevel(y, chOff);
      }
    }
    prevKey = key;
    for (let p = 0; p < P; p++) {
      const top = p * pitch;
      for (let y = 0; y < ph; y++) px32[(top + y) * w + o] = levelColors[colLv[p * ph + y]];
      // 段の間(と端数の行)は黒
      const end = p === P - 1 ? H : top + pitch;
      for (let y = top + ph; y < end; y++) px32[y * w + o] = black;
    }
  }
  const px = new Uint8ClampedArray(pixelBuf, 0, need);
  sctx.putImageData(new ImageData(px, w, H), x0, 0);
}

/** 全体を描き直す */
export function redrawAll(): void {
  if (state.width && state.height) paint(0, state.width);
}

/** 画面を n 列ぶん左へずらして、右端に新しい列を描く(ライブ中の流れる表示) */
export function scrollBy(n: number): void {
  const W = state.width;
  if (n <= 0 || !W) return;
  if (n >= W) {
    paint(0, W);
    return;
  }
  sctx.drawImage(specCanvas, -n, 0);
  paint(W - n, W);
}

/** 画面上の位置 (x, y)(デバイスピクセル)の時刻と dB。データが無ければ db = null */
export function probe(x: number, y: number): { t: number; db: number | null } {
  const pps = ppsDev();
  const t = timeAtX(x, pps);
  if (!rows || !state.height || !select(t, 0.5 / pps)) return { t, db: null };
  const { p, ly } = panelAt(y);
  const q = rowLevel(Math.round(ly), channelOfPanel(p) * hist.bins);
  return { t, db: q ? levelToDb(q) : null };
}
