import { expect, it } from 'vitest';
import { thunderNear, thunderSpans } from './thunder.ts';

const HOUR_MS = 3_600_000;
const at = (hour: number) => hour * HOUR_MS;

it('代码说明的是此前一小时，相近的合为一段', () => {
  const codes = Array<number | null>(48).fill(3);
  for (const hour of [10, 11, 14, 30]) codes[hour] = 95;
  codes[20] = null;
  codes[31] = 99;
  expect(thunderSpans(0, codes)).toEqual([
    [at(9), at(14)],
    [at(29), at(31)],
  ]);
  // 阵雨不算
  expect(thunderSpans(0, [80, 81, 82, 86])).toEqual([]);
});

it('提前半天提示，过去后不再提示', () => {
  const spans = thunderSpans(
    0,
    Array.from({ length: 40 }, (_, i) => (i === 30 ? 95 : 0)),
  );
  expect(thunderNear(spans, at(16))).toBeNull();
  expect(thunderNear(spans, at(17))).toEqual([at(29), at(30)]);
  expect(thunderNear(spans, at(29.5))).toEqual([at(29), at(30)]);
  expect(thunderNear(spans, at(30))).toBeNull();
});
