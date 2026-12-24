import { describe, expect, it } from 'vitest';
import { createSurfaceNoise, DETAIL_SIZE as N } from './surface-noise.ts';

describe('地表细节贴图', () => {
  const pixels = createSurfaceNoise();
  const channel = (c: number) =>
    Array.from({ length: N * N }, (_, i) => (pixels[i * 4 + c] / 127.5 - 1) * 3);

  it('各通道平均为 0，均方根为 1（编码上限的三分之一）', () => {
    for (const c of [0, 1, 2]) {
      const values = channel(c);
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      const rms = Math.sqrt(values.reduce((sum, value) => sum + value ** 2, 0) / values.length);
      expect(Math.abs(mean)).toBeLessThan(0.02);
      expect(rms).toBeCloseTo(1, 1);
    }
  });

  it('首尾相接：跨过边缘的变化与内部一样平缓', () => {
    const shade = channel(2);
    const step = (from: number, to: number) => {
      const steps = Array.from({ length: N }, (_, y) => shade[y * N + to] - shade[y * N + from]);
      return Math.sqrt(steps.reduce((sum, value) => sum + value ** 2, 0) / N);
    };
    expect(step(N - 1, 0) / step(100, 101)).toBeLessThan(1.5);
  });
});
