export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** 昇順に並ぶ値 at(0)〜at(n - 1) で、x 以上になる最初の位置。無ければ n */
export function lowerBound(n: number, at: (i: number) => number, x: number): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (at(mid) < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 昇順に並ぶ値 at(0)〜at(n - 1) で、x より大きくなる最初の位置。無ければ n */
export function upperBound(n: number, at: (i: number) => number, x: number): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (at(mid) <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
