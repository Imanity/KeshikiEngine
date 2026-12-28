import { describe, expect, it } from 'vitest';
import { RAD, type Vec3 } from '../math/vec3.ts';
import { eastNorthOf, groundTrack } from '../terrain/geodesy.ts';
import { earthCurve } from '../terrain/skyline.ts';
import { type Box, boxes } from './box.fixture.ts';
import { Footprints } from './footprints.ts';
import {
  dressLandmark,
  LANDMARK_REACH_M,
  LANDMARKS,
  type Landmark,
  landmarksAround,
  placeLandmark,
  removeLandmarks,
  surroundsEye,
  Trimmings,
} from './landmark.ts';
import type { LandmarkShape } from './landmark-file.ts';
import { FACADE } from './massing.ts';
import { ModelBuilder } from './model-mesh.ts';
import { hullOf } from './outline.ts';

const SITE = { latitude: 35.6 * RAD, longitude: 139.6 * RAD, refraction: true };
const byId = (id: string) => LANDMARKS.find((landmark) => landmark.id === id) as Landmark;

const RED: Vec3 = [0.8, 0, 0];
const BLUE: Vec3 = [0, 0, 0.8];
/** 两个构件的塔：竖直的红色一片，与朝上的蓝色玻璃一片，后者高处有灯 */
const towerAt = (latitude: number, longitude: number): Landmark => ({
  id: 'tower',
  name: '塔',
  latitude,
  longitude,
  heightM: 100,
  parts: [
    { vertices: 3, color: RED },
    { vertices: 3, color: BLUE, glass: true, lamp: [100, 50, 0], litAboveM: 80 },
  ],
});
const SHAPE: LandmarkShape = {
  positions: Float32Array.of(0, 0, 0, 0, 0, 100, 1, 0, 0, 5, 0, 90, 5, 0, 100, 6, 0, 90),
  // 与顶点的顺序相反，且逐渐变化
  normals: Float32Array.of(0, 1, 0, 0.6, 0.8, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0),
  indices: Uint32Array.of(0, 1, 2, 3, 4, 5),
};

describe('放置精细模型', () => {
  const [latitude, longitude] = groundTrack(SITE, 90 * RAD)(LANDMARK_REACH_M);

  it('锚点落在所给的坐标上，地面随距离下弯', () => {
    const { mesh, center, groundM } = placeLandmark(towerAt(latitude, longitude), SHAPE, SITE, 20);
    const [east, north] = eastNorthOf(SITE)({ latitude, longitude });
    expect(center).toEqual([east, north]);
    expect(mesh.positions[0]).toBeCloseTo(east, 1);
    expect(mesh.positions[1]).toBeCloseTo(north, 1);
    expect(groundM).toBeCloseTo(20 - (east ** 2 + north ** 2) * earthCurve(SITE), 6);
    expect(mesh.positions[5] - mesh.positions[2]).toBeCloseTo(100, 2);
  });

  it('远处的正北不与机位的平行，模型与法线随之转动', () => {
    // 锚点正北 1000 m 处的一点，直接由坐标换算
    const [north1000] = groundTrack({ latitude, longitude }, 0)(1000);
    const expected = eastNorthOf(SITE)({ latitude: north1000, longitude });
    const shape = { ...SHAPE, positions: SHAPE.positions.with(1, 1000) };
    const { mesh, center } = placeLandmark(towerAt(latitude, longitude), shape, SITE, 0);
    expect(Math.abs(mesh.positions[0] - expected[0])).toBeLessThan(0.2);
    expect(Math.abs(mesh.positions[1] - expected[1])).toBeLessThan(0.2);
    const [nx, ny] = mesh.normals as Float32Array;
    expect(Math.atan2(nx, ny)).toBeCloseTo(
      Math.atan2(expected[0] - center[0], expected[1] - center[1]),
      4,
    );
  });
});

it('每个构件有自己的颜色、样式与灯光，明暗依数据给出的法线', () => {
  const landmark = towerAt(SITE.latitude, SITE.longitude);
  const placed = placeLandmark(landmark, SHAPE, SITE, 0);
  const builder = new ModelBuilder();
  builder.add(placed.mesh, dressLandmark(landmark, placed, 7));
  const { tints, glows, normals, owners } = builder.finish();
  const last = tints.length - 4;
  expect([...tints.subarray(0, 4)]).toEqual([204, 0, 0, FACADE.blank]);
  expect([...tints.subarray(last)]).toEqual([0, 0, 204, FACADE.glass]);
  expect([...glows.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
  // 1000 lx 与 1020 m 为 255，照度取平方根
  expect([...glows.subarray(last)]).toEqual([81, 57, 0, 20]);
  expect(new Set(owners)).toEqual(new Set([7]));
  // 0.6、0.8 与 1 都在：没有换成三角形的法线，也没有因顶点的顺序而翻转
  expect([...normals.filter((_, i) => i % 4 === 0)]).toContain(76);
  expect([...normals.filter((_, i) => i % 4 === 1)]).toContain(127);
});

it('四周的地标由近到远，别处的不在其中', () => {
  const near = landmarksAround(byId('shanghai-tower'));
  expect(near.map(({ landmark }) => landmark.id)).toEqual([
    'shanghai-tower',
    'shanghai-wfc',
    'oriental-pearl',
  ]);
  expect(near[0].distanceM).toBe(0);
  expect(landmarksAround({ latitude: 0, longitude: 0 })).toEqual([]);
});

describe('眼睛是否在它里面', () => {
  const EYE_M = 1.6;
  const wall = (west: number, south: number, width: number, depth: number): Box => ({
    west,
    south,
    width,
    depth,
    bottom: 0,
    top: 100,
  });

  it('四面是墙时在里面，眼睛高过墙时不在', () => {
    const shaft = boxes(wall(-5, -5, 10, 10));
    expect(surroundsEye(shaft, EYE_M)).toBe(true);
    expect(surroundsEye(shaft, 101)).toBe(false);
    expect(surroundsEye(boxes(wall(5, -5, 10, 10)), EYE_M)).toBe(false);
  });

  it('站在铁塔的塔脚之间，看得见四周', () => {
    const legs = [wall(-50, -50, 10, 10), wall(40, -50, 10, 10), wall(-50, 40, 10, 10)];
    expect(surroundsEye(boxes(...legs, wall(40, 40, 10, 10)), EYE_M)).toBe(false);
  });
});

it('四条腿的铁塔，中间空处也算它的占地', () => {
  const leg = { width: 10, depth: 10, bottom: 0, top: 100 };
  const { positions } = boxes(
    { ...leg, west: -50, south: -50 },
    { ...leg, west: 40, south: -50 },
    { ...leg, west: -50, south: 40 },
    { ...leg, west: 40, south: 40 },
  );
  const hull = hullOf(positions);
  expect(hull).toHaveLength(4);
  const footprints = new Footprints();
  footprints.fill(hull, 3);
  expect(footprints.ownerAt(0, 0)).toBe(3);
  expect(footprints.ownerAt(-49, 48)).toBe(3);
  expect(footprints.ownerAt(52, 0)).toBeNull();
});

it('紧贴模型的小片算它的一部分，远些的与大些的不算', () => {
  const trimmings = new Trimmings();
  trimmings.add(square(-50, -50, 100), 0);
  expect(trimmings.has(square(52, 0, 2))).toBe(true);
  expect(trimmings.has(square(62, 0, 2))).toBe(false);
  expect(trimmings.has(square(40, 0, 10))).toBe(false);
});

it('登记为已拆掉的房子不画，旁边的照旧', () => {
  const trimmings = new Trimmings();
  trimmings.add(square(-50, -50, 100), 0);
  trimmings.demolish(75, 5);
  expect(trimmings.has(square(70, 0, 10))).toBe(true);
  expect(trimmings.has(square(85, 0, 10))).toBe(false);
});

const square = (west: number, south: number, size: number) => [
  { x: west, y: south },
  { x: west + size, y: south },
  { x: west + size, y: south + size },
  { x: west, y: south + size },
];

describe('由城市模型中去掉地标', () => {
  /** 占地转过 45° 的地标，高 300 m：外接的矩形只有一半在其中 */
  const hull = [
    { x: 60, y: 0 },
    { x: 0, y: 60 },
    { x: -60, y: 0 },
    { x: 0, y: -60 },
  ];
  const remove = (...list: Box[]) => {
    const [footprints, trimmings] = [new Footprints(), new Trimmings()];
    footprints.fill(hull, 0);
    trimmings.add(hull, 0);
    const mesh = boxes(...list);
    return { mesh, solids: removeLandmarks([mesh], footprints, trimmings, () => 300) };
  };
  const box = (change: Partial<Box>): Box => ({
    ...{ west: -20, south: -20, width: 40, depth: 40, bottom: 0, top: 300 },
    ...change,
  });

  it('占地在它以内的整栋去掉，旁边的留下', () => {
    const { mesh, solids } = remove(box({}), box({ west: 50, south: 30, feature: 1 }));
    expect(solids[0]).toBeUndefined();
    expect(solids[1]).toMatchObject({ west: 50, east: 90, top: 300 });
    expect(mesh.indices).toHaveLength(36);
  });

  it('与裙楼连成一栋的，只去掉塔身', () => {
    const podium = box({ west: -200, south: -100, width: 400, depth: 200, top: 40 });
    const { mesh, solids } = remove(podium, box({}));
    expect(solids[0]).toMatchObject({ west: -200, east: 200, top: 40 });
    expect(mesh.indices).toHaveLength(36);
  });

  it('塔脚之间的矮房子大半在外面时照旧，不从中截断', () => {
    const { mesh } = remove(box({ west: 20, south: 20, width: 60, depth: 40, top: 8 }));
    expect(mesh.indices).toHaveLength(36);
  });
});
