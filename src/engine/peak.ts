/** スペクトルのピーク。純粋な計算のみ。 */
import { clamp } from './util';

/**
 * 周波数データ d(dB)の、局所最大のビン k の周波数を、放物線補間でビン間隔より細かく求める。
 * freqs は各ビンの中心周波数(等間隔でなくてもよい)。k は両端以外のビン
 */
export function refinePeak(d: ArrayLike<number>, freqs: ArrayLike<number>, k: number): number {
  const f = freqs[k];
  const a = d[k - 1];
  const c = d[k + 1];
  if (!isFinite(a) || !isFinite(c)) return f;
  const den = a - 2 * d[k] + c;
  if (!den) return f;
  const delta = clamp((0.5 * (a - c)) / den, -0.5, 0.5);
  return delta >= 0 ? f + delta * (freqs[k + 1] - f) : f + delta * (f - freqs[k - 1]);
}
