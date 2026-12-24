import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { boxes, placed } from './box.fixture.ts';
import { eastNorthUpOf, facingOf, ModelBuilder, moveToSite, solidsOf } from './model-mesh.ts';

const TOWER = { west: 40, south: 90, width: 20, depth: 10, bottom: -5, top: 55 };

const build = (
  mesh = boxes(TOWER),
  placement = placed({ center: [50, 95], baseM: -5, groundM: -5 }),
) => {
  const builder = new ModelBuilder();
  builder.add(mesh, [placement]);
  return builder.finish();
};

describe('把城市模型移到机位四周', () => {
  // WGS-84 椭球面上北纬 45°、经度 0° 处的地心坐标，EPSG Guidance Note 7-2 的公式
  const [X, Z] = [4517590.879, 4487348.409];
  const site = { latitude: 45 * RAD, longitude: 0 };

  it('机位处为原点，沿铅垂线向上为 z', () => {
    const { place } = eastNorthUpOf(site);
    place([X, 0, Z]).forEach((value) => {
      expect(value).toBeCloseTo(0, 2);
    });
    const up = place([X + Math.SQRT1_2 * 100, 0, Z + Math.SQRT1_2 * 100]);
    expect(up[2]).toBeCloseTo(100, 2);
    expect(place([X, 30, Z])[0]).toBeCloseTo(30, 2);
  });

  it('glTF 的坐标以 y 轴朝上，先转为地心坐标', () => {
    // 地心坐标中的 (0, 0, 1)，在 glTF 中是 (0, 1, 0)
    const mesh = { ...boxes(TOWER), positions: Float32Array.of(0, 1, 0) };
    moveToSite(mesh, [X, 0, Z], site);
    expect(mesh.positions[0]).toBeCloseTo(0, 2);
    expect(mesh.positions[1]).toBeCloseTo(Math.SQRT1_2, 2);
    expect(mesh.positions[2]).toBeCloseTo(Math.SQRT1_2, 2);
  });
});

it('三角形的朝向与面积由顶点求得', () => {
  const { positions, indices } = boxes(TOWER);
  const [south, east] = [0, 6].map((i) => facingOf(positions, ...cornersAt(indices, i)));
  expect(south.normal[1]).toBeCloseTo(-1);
  expect(south.areaM2).toBeCloseTo((20 * 60) / 2);
  expect(east.normal[0]).toBeCloseTo(1);
});

const cornersAt = (indices: Uint32Array, i: number) =>
  [...indices.subarray(i, i + 3)] as [number, number, number];

it('量出每栋楼的大小，分在两组三角形中的合在一起', () => {
  const base = boxes({ ...TOWER, top: 25, feature: 2 });
  const crown = boxes({ ...TOWER, bottom: 25, feature: 2 });
  const solids = solidsOf([base, crown]);
  expect(solids[0]).toBeUndefined();
  expect(solids[2]).toMatchObject({ west: 40, east: 60, south: 90, north: 100 });
  expect(solids[2]).toMatchObject({ bottom: -5, top: 55, aroundEye: false });
  expect(solids[2]?.volumeM3).toBeCloseTo(20 * 10 * 60);
  const [around] = solidsOf([boxes({ ...TOWER, west: -7, south: -4 })]);
  expect(around).toMatchObject({ areaM2: 200, aroundEye: true });
});

describe('可以直接绘制的形体', () => {
  it('不画贴着地面的底面，墙与屋顶各有颜色', () => {
    const { normals, tints, owners } = build();
    const upward = [...normals].filter((_, i) => i % 4 === 2);
    const facades = [...tints].filter((_, i) => i % 4 === 3);
    expect(Math.min(...upward)).toBe(0);
    expect(facades).toEqual(upward.map((up) => (up > 0 ? 0 : 1)));
    expect(new Set(owners)).toEqual(new Set([0]));
  });

  it('同一面墙的窗按同一格线排列，由楼的正中与地面数起', () => {
    const { positions, normals, panes } = build();
    for (let i = 0; i < positions.length / 3; i++) {
      if (normals[4 * i + 1] > -100) continue;
      expect(panes[4 * i]).toBeCloseTo((50 - positions[3 * i]) * -0.25, 4);
      expect(panes[4 * i + 1]).toBeCloseTo((positions[3 * i + 2] + 5) / 3, 4);
    }
  });

  it('楼顶只随整座城市移动；底面悬空时墙脚延伸到地面，画到地下时留在原处', () => {
    const reach = (groundM: number) => {
      const { positions } = build(boxes(TOWER), placed({ raiseM: 7, baseM: 2, groundM }));
      const heights = [...positions].filter((_, i) => i % 3 === 2);
      return [Math.min(...heights), Math.max(...heights)];
    };
    expect(reach(-1)).toEqual([-1, 62]);
    expect(reach(4)).toEqual([2, 62]);
  });

  it('近处的长墙断成几段，总面积不变', () => {
    const wall = { west: -100, south: 20, width: 200, depth: 1, bottom: 0, top: 10 };
    const { positions, indices } = build(boxes(wall), placed());
    let areaM2 = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const { normal, areaM2: area } = facingOf(positions, ...cornersAt(indices, i));
      if (normal[1] < -0.9) areaM2 += area;
    }
    expect(indices.length / 3).toBeGreaterThan(20);
    expect(areaM2).toBeCloseTo(2000, 1);
  });
});
