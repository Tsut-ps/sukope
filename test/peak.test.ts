import { describe, expect, it } from 'vitest';
import { refinePeak } from '../src/engine/peak';

describe('ピークの放物線補間(refinePeak)', () => {
  const freqs = [0, 10, 20, 30, 40];

  it('両隣が同じ高さなら、ビンの中心のまま', () => {
    expect(refinePeak([-60, -40, -20, -40, -60], freqs, 2)).toBe(20);
  });

  it('高いほうの隣へ寄る(半ビンを超えない)', () => {
    const f = refinePeak([-60, -40, -20, -25, -60], freqs, 2);
    expect(f).toBeGreaterThan(20);
    expect(f).toBeLessThanOrEqual(25);
    expect(refinePeak([-60, -25, -20, -40, -60], freqs, 2)).toBeLessThan(20);
  });

  it('隣が -Infinity(無音)なら補間しない', () => {
    expect(refinePeak([-60, -Infinity, -20, -30, -60], freqs, 2)).toBe(20);
  });
});
