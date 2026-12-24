import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { packOutline, simplify, tileOf, tilesWithin, unpackOutline } from './high-rises.ts';
import type { Ring } from './outline.ts';

it('轮廓编码后误差不超过约 1 m', () => {
  const outline: [number, number][] = [
    [121.50121, 31.23972],
    [121.50188, 31.23969],
    [121.50184, 31.23914],
  ];
  const points = unpackOutline([0, 200, 0, ...packOutline(outline)]);
  expect(points).toHaveLength(3);
  points.forEach(({ latitude, longitude }, i) => {
    expect(longitude / RAD).toBeCloseTo(outline[i][0], 5);
    expect(latitude / RAD).toBeCloseTo(outline[i][1], 5);
  });
});

describe('分块', () => {
  it('四周的块包含该处以及范围内的邻块', () => {
    const [latitude, longitude] = [31.24 * RAD, 121.49 * RAD];
    const names = tilesWithin(latitude, longitude, 60_000);
    expect(names).toContain(tileOf(latitude, longitude));
    for (const [north, east] of [
      [0.5, 0],
      [-0.5, 0],
      [0, 0.6],
      [0, -0.6],
    ])
      expect(names).toContain(tileOf(latitude + north * RAD, longitude + east * RAD));
    expect(names.length).toBeLessThanOrEqual(4);
  });

  it('跨越 180° 经线时回到另一侧', () => {
    const names = tilesWithin(-17 * RAD, 179.9 * RAD, 60_000);
    expect(names).toContain(tileOf(-17 * RAD, -179.9 * RAD));
  });
});

describe('简化轮廓', () => {
  const rectangle: Ring = [
    { x: 0, y: 0 },
    { x: 20, y: 0.5 },
    { x: 40, y: 0 },
    { x: 40, y: 30 },
    { x: 0, y: 30 },
  ];

  it('去掉几乎在一条直线上的点，保留拐角', () => {
    expect(simplify(rectangle, 1.5)).toEqual(rectangle.filter((_, i) => i !== 1));
  });

  it('圆柱仍是圆柱', () => {
    const circle = Array.from({ length: 64 }, (_, i) => ({
      x: 20 * Math.cos((i * Math.PI) / 32),
      y: 20 * Math.sin((i * Math.PI) / 32),
    }));
    const simple = simplify(circle, 1.5);
    expect(simple.length).toBeGreaterThanOrEqual(8);
    expect(simple.length).toBeLessThan(20);
  });
});
