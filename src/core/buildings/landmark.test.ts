import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { eastNorthOf, groundTrack } from '../terrain/geodesy.ts';
import { earthCurve } from '../terrain/skyline.ts';
import { boxes } from './box.fixture.ts';
import { Footprints } from './footprints.ts';
import { hullOf, type Landmark, placeLandmark, Trimmings } from './landmark.ts';

const SITE = { latitude: 35.6 * RAD, longitude: 139.6 * RAD, refraction: true };

const landmarkAt = (latitude: number, longitude: number, positions: number[]): Landmark => ({
  id: 'tower',
  name: '塔',
  latitude,
  longitude,
  positions: Float32Array.from(positions),
  indices: Uint32Array.of(0, 1, 2),
  looks: {},
});

describe('放置应用自带的模型', () => {
  const [latitude, longitude] = groundTrack(SITE, 90 * RAD)(50_000);

  it('锚点落在所给的坐标上，地面随距离下弯', () => {
    const landmark = landmarkAt(latitude, longitude, [0, 0, 0, 0, 0, 634, 1, 0, 0]);
    const { mesh, groundM } = placeLandmark(landmark, SITE, 20);
    const [east, north] = eastNorthOf(SITE)({ latitude, longitude });
    expect(mesh.positions[0]).toBeCloseTo(east, 1);
    expect(mesh.positions[1]).toBeCloseTo(north, 1);
    expect(groundM).toBeCloseTo(20 - (east ** 2 + north ** 2) * earthCurve(SITE), 6);
    expect(mesh.positions[5] - mesh.positions[2]).toBeCloseTo(634, 2);
  });

  it('远处的正北不与机位的平行，模型随之转动', () => {
    // 锚点正北 1000 m 处的一点，直接由坐标换算
    const [north1000] = groundTrack({ latitude, longitude }, 0)(1000);
    const expected = eastNorthOf(SITE)({ latitude: north1000, longitude });
    const landmark = landmarkAt(latitude, longitude, [0, 1000, 0, 0, 0, 0, 1, 0, 0]);
    const { positions } = placeLandmark(landmark, SITE, 0).mesh;
    expect(Math.abs(positions[0] - expected[0])).toBeLessThan(0.2);
    expect(Math.abs(positions[1] - expected[1])).toBeLessThan(0.2);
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

const square = (west: number, south: number, size: number) => [
  { x: west, y: south },
  { x: west + size, y: south },
  { x: west + size, y: south + size },
  { x: west, y: south + size },
];
