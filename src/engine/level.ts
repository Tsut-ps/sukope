/** レベルバー。ハンドルをドラッグして、色に割り当てる dB の下限・上限を設定する。 */
import { ctx2d } from './dom';
import { COLOR } from './theme';
import { rt } from '../runtime.svelte';
import { DB_GAP, DEFAULTS, settings } from '../settings.svelte';
import { colorIndex, DB_HI, DB_LO, getCmap } from './colormap';
import { clamp } from './util';

type Handle = 'min' | 'max';

let lvl!: HTMLCanvasElement;
let g!: CanvasRenderingContext2D;
let bound = false;

/** キャンバスの大きさ(CSS px)。幅は画面幅に追従する */
const CANVAS_H = 52;
const MIN_W = 220;
const FALLBACK_W = 360;
let canvasW = FALLBACK_W;
/** 色のバーの位置(CSS px)。左右に目盛りの文字の余白を取る */
const BAR_MARGIN = 36;
const BAR_LEFT = BAR_MARGIN;
let barRight = canvasW - BAR_MARGIN;
const BAR_TOP = 20;
const BAR_BOTTOM = 32;

const dbToX = (db: number): number => BAR_LEFT + ((db - DB_LO) / (DB_HI - DB_LO)) * (barRight - BAR_LEFT);
const xToDb = (x: number): number => DB_LO + ((x - BAR_LEFT) / (barRight - BAR_LEFT)) * (DB_HI - DB_LO);

/** ドラッグやキー操作で動かすハンドル */
let activeHandle: Handle = 'min';

export function drawLevel(): void {
  if (!bound) return;
  const d = window.devicePixelRatio || 1;
  canvasW = Math.max(MIN_W, lvl.clientWidth || FALLBACK_W);
  barRight = canvasW - BAR_MARGIN;
  if (lvl.width !== Math.round(canvasW * d) || lvl.height !== Math.round(CANVAS_H * d)) {
    lvl.width = Math.round(canvasW * d);
    lvl.height = Math.round(CANVAS_H * d);
  }
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, canvasW, CANVAS_H);
  const min = settings.dbMin;
  const max = settings.dbMax;
  const cmap = getCmap(settings.colormap);
  const w = barRight - BAR_LEFT;
  for (let px = 0; px < w; px++) {
    // 実際のスペクトログラムと同じ対応で塗る
    const i = colorIndex(xToDb(BAR_LEFT + px + 0.5), min, max);
    g.fillStyle = `rgb(${cmap[i * 3]},${cmap[i * 3 + 1]},${cmap[i * 3 + 2]})`;
    g.fillRect(BAR_LEFT + px, BAR_TOP, 1, BAR_BOTTOM - BAR_TOP);
  }
  g.strokeStyle = COLOR.line;
  g.lineWidth = 1;
  g.strokeRect(BAR_LEFT - 0.5, BAR_TOP - 0.5, w + 1, BAR_BOTTOM - BAR_TOP + 1);
  g.font = '10px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'top';
  for (let db = DB_LO; db <= DB_HI; db += 20) {
    // 目盛り
    const x = Math.round(dbToX(db)) + 0.5;
    g.strokeStyle = COLOR.lineHi;
    g.beginPath();
    g.moveTo(x, BAR_BOTTOM + 1);
    g.lineTo(x, BAR_BOTTOM + 4);
    g.stroke();
    if (db % 40 === 0) {
      g.fillStyle = COLOR.muted;
      g.fillText(String(db), x, BAR_BOTTOM + 6);
    }
  }
  if (rt.level != null) {
    // 現在のピークレベル
    const x = Math.round(dbToX(clamp(rt.level, DB_LO, DB_HI)));
    g.fillStyle = COLOR.halo;
    g.fillRect(x - 2, BAR_TOP - 2, 4, BAR_BOTTOM - BAR_TOP + 4);
    g.fillStyle = COLOR.ink;
    g.fillRect(x - 1, BAR_TOP - 1, 2, BAR_BOTTOM - BAR_TOP + 2);
  }
  g.font = '11px system-ui, sans-serif';
  g.textBaseline = 'top';
  for (const k of ['min', 'max'] as const) {
    // ハンドル
    const db = k === 'min' ? settings.dbMin : settings.dbMax;
    const x = Math.round(dbToX(db)) + 0.5;
    const col = k === activeHandle ? COLOR.accent : COLOR.text;
    g.fillStyle = col;
    g.strokeStyle = col;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, BAR_TOP - 5);
    g.lineTo(x, BAR_BOTTOM + 3);
    g.stroke();
    g.beginPath();
    g.moveTo(x - 5, BAR_TOP - 8);
    g.lineTo(x + 5, BAR_TOP - 8);
    g.lineTo(x, BAR_TOP - 1);
    g.closePath();
    g.fill();
    g.textAlign = k === 'min' ? 'right' : 'left';
    g.fillText(`${db} dB`, x + (k === 'min' ? 5 : -5), 0);
  }
}

const getDb = (k: Handle): number => (k === 'min' ? settings.dbMin : settings.dbMax);

function setDb(k: Handle, v: number): void {
  const r = Math.round(v);
  if (k === 'min') settings.dbMin = clamp(r, DB_LO, settings.dbMax - DB_GAP);
  else settings.dbMax = clamp(r, settings.dbMin + DB_GAP, DB_HI);
}

const pointerDb = (e: PointerEvent): number => {
  const r = lvl.getBoundingClientRect();
  return xToDb(((e.clientX - r.left) * canvasW) / r.width);
};

/** キャンバスを結びつけ、ドラッグ・キー操作を受け付ける。戻り値は後片付け */
export function initLevel(canvas: HTMLCanvasElement): () => void {
  lvl = canvas;
  g = ctx2d(canvas);
  bound = true;
  const ac = new AbortController();
  const { signal } = ac;
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      const db = pointerDb(e);
      const dm = Math.abs(db - settings.dbMin);
      const dM = Math.abs(db - settings.dbMax);
      activeHandle = dm < dM || (dm === dM && db < settings.dbMin) ? 'min' : 'max';
      canvas.setPointerCapture(e.pointerId);
      canvas.focus({ preventScroll: true });
      setDb(activeHandle, db);
      drawLevel();
      e.preventDefault();
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (canvas.hasPointerCapture(e.pointerId)) setDb(activeHandle, pointerDb(e));
    },
    { signal },
  );
  canvas.addEventListener(
    'dblclick',
    () => {
      settings.dbMin = DEFAULTS.dbMin;
      settings.dbMax = DEFAULTS.dbMax;
    },
    { signal },
  );
  canvas.addEventListener(
    'keydown',
    (e) => {
      const step = e.shiftKey ? 5 : 1;
      if (e.key === 'ArrowLeft') setDb(activeHandle, getDb(activeHandle) - step);
      else if (e.key === 'ArrowRight') setDb(activeHandle, getDb(activeHandle) + step);
      else if (e.key === 'ArrowUp') {
        activeHandle = 'max';
        drawLevel();
      } else if (e.key === 'ArrowDown') {
        activeHandle = 'min';
        drawLevel();
      } else return;
      e.preventDefault();
    },
    { signal },
  );
  const ro = new ResizeObserver(() => drawLevel());
  ro.observe(canvas);
  drawLevel();
  return () => {
    ac.abort();
    ro.disconnect();
    bound = false;
  };
}
