import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { utmProjection } from './utm.ts';

const project = (zone: number, south: boolean, latitude: number, longitude: number) =>
  utmProjection(zone, south)(latitude * RAD, longitude * RAD);

describe('UTM 投影', () => {
  it('加拿大国家电视塔：17 带，东 630084、北 4833438', () => {
    const [east, north] = project(
      17,
      false,
      43 + 38 / 60 + 33.24 / 3600,
      -(79 + 23 / 60 + 13.7 / 3600),
    );
    expect(Math.abs(east - 630_084)).toBeLessThan(1);
    expect(Math.abs(north - 4_833_438)).toBeLessThan(1);
  });

  it('赤道上，中央经线为 500 km，带的边缘为 166021.443 m', () => {
    const [east, north] = project(31, false, 0, 3);
    expect(east).toBeCloseTo(500_000, 6);
    expect(north).toBe(0);
    expect(project(31, false, 0, 0)[0]).toBeCloseTo(166_021.443, 2);
  });

  it('南半球的北坐标自赤道的 10000 km 递减', () => {
    const [, north] = project(59, true, -43.6, 171);
    const [, mirrored] = project(59, false, 43.6, 171);
    expect(north).toBeCloseTo(1e7 - mirrored, 6);
  });
});
