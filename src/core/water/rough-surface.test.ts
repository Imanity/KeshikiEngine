import { expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { fresnel, viewRoughSurface } from './rough-surface.ts';

it('菲涅耳反射率：垂直时为 ((n−1)/(n+1))²，贴着水面时为 1', () => {
  expect(fresnel(1)).toBeCloseTo((0.34 / 2.34) ** 2, 6);
  expect(fresnel(0)).toBeCloseTo(1, 6);
  // 入射角 60° 时约 6%
  expect(fresnel(Math.cos(60 * RAD))).toBeCloseTo(0.06, 2);
});

it('平静的水面如同镜子', () => {
  const view = viewRoughSurface(20 * RAD, 1e-3);
  expect(view.reflectance).toBeCloseTo(fresnel(Math.sin(20 * RAD)), 3);
  expect(Math.abs(view.lift)).toBeLessThan(1e-3);
  expect(view.spread).toBeCloseTo(2e-3, 3);
  expect(view.facing).toBeCloseTo(Math.sin(20 * RAD), 4);
});

it('有浪时，贴着水面看去反射率远低于 1，倒影来自更高的天空', () => {
  const view = viewRoughSurface(1 * RAD, 0.12);
  expect(view.reflectance).toBeGreaterThan(0.3);
  expect(view.reflectance).toBeLessThan(0.7);
  expect(view.lift).toBeGreaterThan(8 * RAD);
  // 垂直向下看则几乎不受影响
  expect(viewRoughSurface(90 * RAD, 0.12).reflectance).toBeCloseTo(fresnel(1), 2);
});
