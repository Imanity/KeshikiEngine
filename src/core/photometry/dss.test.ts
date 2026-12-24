import { expect, it } from 'vitest';
import { fromLonLat, RAD, type Vec3 } from '../math/vec3.ts';
import { DSS_ZERO_POINT, withoutGhosts, withoutHAlpha } from './dss.ts';

const scaled = (...values: Vec3) => values.map((v) => v * DSS_ZERO_POINT) as Vec3;

it('只在鬼影范围内去掉多出的蓝光', () => {
  const blue = scaled(0.1, 0.8, 1.5);
  const sirius = fromLonLat(101.29 * RAD, -16.72 * RAD);
  expect(withoutGhosts(blue, sirius)).toEqual(blue);
  const ghost = fromLonLat(99.9 * RAD, -13.4 * RAD);
  expect(withoutGhosts(blue, ghost)).toEqual(scaled(0.1, 0.1, 0.1));
});

it('没有 Hα 的天区不改变影像', () => {
  const reddishGalaxy = scaled(3, 2, 1);
  expect(withoutHAlpha(reddishGalaxy, 20)).toEqual(reddishGalaxy);
});

it('发射星云中多出的红光被去掉，其余的光与白色恒星不变', () => {
  const [red, green, blue] = withoutHAlpha(scaled(1.5, 0.9, 0.3), 1200);
  expect(red).toBeCloseTo(blue, 9);
  expect(green).toBeCloseTo(blue, 9);
  expect(blue).toBeCloseTo(0.3 * DSS_ZERO_POINT, 9);
  expect(withoutHAlpha(scaled(6, 6, 6), 1200)).toEqual(scaled(6, 6, 6));
});

it('去掉的红光不超过按 Hα 强度预期的亮度，因此星云中的红星仍然可见', () => {
  const star = scaled(6, 4, 2);
  const [red] = withoutHAlpha(star, 400);
  expect(red).toBeGreaterThan(5.5 * DSS_ZERO_POINT);
  expect(red).toBeLessThan(star[0]);
});
