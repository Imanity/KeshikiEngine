import { expect, it } from 'vitest';
import { createCloudTops } from './cloud-tops.ts';

const SIZE = 128;
const tops = createCloudTops(SIZE);

it('高低均匀分布，云量才能直接当作阈值', () => {
  for (const share of [0.1, 0.3, 0.5, 0.8]) {
    const below = tops.filter((height) => height < share * 256).length / tops.length;
    expect(Math.abs(below - share)).toBeLessThan(0.02);
  }
});

it('首尾相接，铺开时没有接缝', () => {
  const step = (i: number, j: number) => Math.abs(tops[i] - tops[j]);
  const rows = Array.from({ length: SIZE }, (_, i) => i);
  const mean = (steps: number[]) => steps.reduce((a, b) => a + b, 0) / SIZE;
  const inside = mean(rows.map((row) => step(row * SIZE + SIZE / 2, row * SIZE + SIZE / 2 + 1)));
  const across = mean(rows.map((row) => step(row * SIZE + SIZE - 1, row * SIZE)));
  const upward = mean(rows.map((column) => step((SIZE - 1) * SIZE + column, column)));
  expect(across).toBeLessThan(2 * inside);
  expect(upward).toBeLessThan(2 * inside);
});
