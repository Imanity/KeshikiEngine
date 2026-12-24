import { expect, it } from 'vitest';
import { createCloudNoise, NOISE_SIZE } from './cloud-noise.ts';

const pixels = createCloudNoise();
const channel = (layer: number) =>
  Array.from({ length: NOISE_SIZE * NOISE_SIZE }, (_, i) => pixels[i * 4 + layer]);

it.each([0, 1, 2])('第 %d 层按阈值截取的面积等于云量', (layer) => {
  const values = channel(layer);
  for (const cover of [0.1, 0.5, 0.9]) {
    const covered = values.filter((value) => value / 255 > 1 - cover).length / values.length;
    expect(Math.abs(covered - cover)).toBeLessThan(0.02);
  }
});

it.each([0, 1, 2])('第 %d 层左右、上下首尾相接', (layer) => {
  const values = channel(layer);
  const at = (x: number, y: number) => values[y * NOISE_SIZE + x];
  const mean = (step: (i: number) => number) =>
    Array.from({ length: NOISE_SIZE }, (_, i) => Math.abs(step(i))).reduce((a, b) => a + b) /
    NOISE_SIZE;
  const inside = mean((i) => at(100, i) - at(101, i)) + mean((i) => at(i, 100) - at(i, 101));
  const seam =
    mean((i) => at(NOISE_SIZE - 1, i) - at(0, i)) + mean((i) => at(i, NOISE_SIZE - 1) - at(i, 0));
  expect(seam).toBeLessThan(3 * inside + 2);
});
