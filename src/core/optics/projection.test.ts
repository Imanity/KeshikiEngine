import { describe, expect, it } from 'vitest';
import { angleBetween, fromLonLat, RAD, type Vec3 } from '../math/vec3.ts';
import {
  fovOfExtent,
  frameView,
  ndcToDirection,
  planeHalfExtent,
  project,
  toViewSpace,
  unproject,
} from './projection.ts';

const viewDirections: Vec3[] = [0, 0.1, 30, 60, 85].flatMap((theta) =>
  [0, 75, 200].map(
    (phi): Vec3 => [
      Math.sin(theta * RAD) * Math.cos(phi * RAD),
      Math.sin(theta * RAD) * Math.sin(phi * RAD),
      Math.cos(theta * RAD),
    ],
  ),
);

describe('投影', () => {
  it.each([0, 0.4, 1])('k=%d 时投影与反投影互逆', (k) => {
    for (const dir of viewDirections) {
      const p = project(dir, k);
      expect(p).not.toBeNull();
      if (p) expect(angleBetween(unproject(...p, k), dir)).toBeLessThan(1e-12);
    }
  });

  it('k=0 是直线投影，k=1 是球极投影', () => {
    expect(planeHalfExtent(90 * RAD, 0)).toBeCloseTo(Math.tan(45 * RAD), 12);
    expect(planeHalfExtent(90 * RAD, 1)).toBeCloseTo(Math.tan(22.5 * RAD), 12);
  });

  it.each([0, 0.4, 1])('k=%d 时由平面半宽可还原视场', (k) => {
    for (const fov of [0.1, 24, 100, 160])
      expect(fovOfExtent(planeHalfExtent(fov * RAD, k), k) / RAD).toBeCloseTo(fov, 6);
  });

  it('面向北时，东在左、天顶在上', () => {
    // 这里的经度取赤经：赤经增大的方向为东
    const frame = frameView({ forward: fromLonLat(1, 0), fov: 1, k: 1 }, 1600, 900);
    expect(toViewSpace(fromLonLat(1.1, 0), frame)[0]).toBeLessThan(0);
    expect(toViewSpace(fromLonLat(1, 0.1), frame)[1]).toBeGreaterThan(0);
  });

  it('画面长边恰好等于视场角', () => {
    const frame = frameView({ forward: fromLonLat(1, 0.5), fov: 60 * RAD, k: 1 }, 1600, 900);
    expect(angleBetween(ndcToDirection(-1, 0, frame), ndcToDirection(1, 0, frame))).toBeCloseTo(
      60 * RAD,
      10,
    );
  });

  it('视场 0.1° 时，单精度运算的误差小于 0.1 像素', () => {
    const f32 = Math.fround;
    const frame = frameView({ forward: fromLonLat(1.4, -0.09), fov: 0.1 * RAD, k: 1 }, 2560, 1440);
    const dot32 = (a: Vec3, b: Vec3) =>
      f32(
        f32(f32(f32(a[0]) * f32(b[0])) + f32(f32(a[1]) * f32(b[1]))) + f32(f32(a[2]) * f32(b[2])),
      );
    for (let i = 0; i < 500; i++) {
      const dir = ndcToDirection(Math.sin(i), Math.cos(i * 1.7), frame);
      const exact = toViewSpace(dir, frame);
      const error = Math.hypot(dot32(dir, frame.right) - exact[0], dot32(dir, frame.up) - exact[1]);
      expect(error / frame.pixelAngle).toBeLessThan(0.1);
    }
  });
});
