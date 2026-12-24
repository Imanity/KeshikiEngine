import { describe, expect, it } from 'vitest';
import { fromHalf, toHalf } from './half-float.ts';

describe('半精度浮点', () => {
  it('IEEE 754 的已知编码', () => {
    expect([1, -2, 0.5, 65_504, 0, 1 / 3].map(toHalf)).toEqual([
      0x3c00, 0xc000, 0x3800, 0x7bff, 0, 0x3555,
    ]);
  });

  it('往返的相对误差不超过 2⁻¹¹', () => {
    for (let value = 0.001; value < 60_000; value *= 1.37)
      for (const signed of [value, -value])
        expect(Math.abs(fromHalf(toHalf(signed)) / signed - 1)).toBeLessThanOrEqual(2 ** -11);
  });
});
