import { describe, expect, it } from 'vitest';
import { fromHalf } from '../math/half-float.ts';
import { RAD, type Vec3 } from '../math/vec3.ts';
import {
  decodeSigned,
  type ElevationWindow,
  encodeLevel,
  LEVEL_SIZE as N,
  SKY_SIZE,
  sampler,
  skyVector,
  smoothGroundAt,
} from './ground-levels.ts';
import { metersPerPixel, toMercator, toPixel } from './mercator.ts';

const HOME = { latitude: 31 * RAD, longitude: 103 * RAD };
const ZOOM = 12;
const spacingM = metersPerPixel(HOME.latitude, ZOOM);
/** 海拔由相对中心的格数（向东、向南）决定 */
const terrain = (elevationAt: (x: number, y: number) => number): ElevationWindow => {
  const [left, top] = toPixel(HOME.latitude, HOME.longitude, ZOOM).map(
    (p) => Math.round(p) - N / 2,
  );
  const elevations = Float32Array.from({ length: N * N }, (_, i) =>
    elevationAt((i % N) - N / 2, Math.floor(i / N) - N / 2),
  );
  return { zoom: ZOOM, left, top, size: N, spacingM, elevations };
};
/** 向东升高的 30° 斜坡，穿过中心处海拔 1000 m */
const slope = terrain((x) => 1_000 + x * spacingM * Math.tan(30 * RAD));
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('天空光照到坡面的比例', () => {
  it('开阔的平地为 1', () => {
    expect(dot(skyVector(new Array(8).fill(0)), [0, 0, 1])).toBeCloseTo(1, 12);
  });

  it('四周被仰角 H 的山环绕的平地为 cos²H', () => {
    const vector = skyVector(new Array(8).fill(Math.tan(35 * RAD)));
    expect(dot(vector, [0, 0, 1])).toBeCloseTo(Math.cos(35 * RAD) ** 2, 12);
  });

  it('没有遮挡的斜坡为 (1 + cosS) / 2', () => {
    // 斜坡自身挡住上坡一侧的天空；只看八个方位，有少许误差
    const ways = Array.from({ length: 8 }, (_, i) => Math.sin((i * Math.PI) / 4));
    const vector = skyVector(ways.map((east) => Math.max(0, east * Math.tan(30 * RAD))));
    const normal: Vec3 = [-Math.sin(30 * RAD), 0, Math.cos(30 * RAD)];
    expect(dot(vector, normal)).toBeCloseTo((1 + Math.cos(30 * RAD)) / 2, 1);
  });
});

describe('一级地形', () => {
  const level = encodeLevel(slope, 1_002);
  const center = (N / 2) * N + N / 2;

  it('海拔记为与眼睛的高差', () => {
    expect(fromHalf(level.heights[center])).toBeCloseTo(-2, 2);
    expect(level.highestM).toBeCloseTo(Math.max(...slope.elevations.slice(0, N)) - 1_002, 1);
  });

  it('在四格之间线性插值，与未编码的高程一致', () => {
    const [latitude, longitude] = [HOME.latitude + 1e-4, HOME.longitude + 2.3e-4];
    const exact = sampler(slope)(...toMercator(latitude, longitude)) - 1_002;
    expect(smoothGroundAt([level], latitude, longitude)).toBeCloseTo(exact, 0);
    expect(smoothGroundAt([level], HOME.latitude + 1, longitude)).toBe(0);
  });

  it('法线垂直于坡面', () => {
    expect(decodeSigned(level.normals[center * 2])).toBeCloseTo(-0.5, 2);
    expect(decodeSigned(level.normals[center * 2 + 1])).toBe(0);
  });

  it('天空矢量与法线点乘，得到斜坡受天光的比例', () => {
    const i = ((SKY_SIZE / 2) * SKY_SIZE + SKY_SIZE / 2) * 4;
    const vector = Array.from(level.sky.slice(i, i + 3), decodeSigned) as Vec3;
    const normal: Vec3 = [-Math.sin(30 * RAD), 0, Math.cos(30 * RAD)];
    expect(dot(vector, normal)).toBeCloseTo((1 + Math.cos(30 * RAD)) / 2, 1);
  });
});

it('按经纬度取样，超出范围为 NaN', () => {
  const at = sampler(slope);
  const [x, y] = toPixel(HOME.latitude, HOME.longitude, ZOOM);
  const column = x - 0.5 - slope.left - N / 2;
  const expected = 1_000 + column * spacingM * Math.tan(30 * RAD);
  expect(at(...toMercator(HOME.latitude, HOME.longitude))).toBeCloseTo(expected, 1);
  expect(y).toBeGreaterThan(slope.top);
  expect(at(...toMercator(HOME.latitude, HOME.longitude + 0.1))).toBeNaN();
});
