import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { boxes, placed } from './box.fixture.ts';
import { isFloodlit, landmarkLampsLit, litShares } from './lamps.ts';
import { WALL_STRIDE } from './massing.ts';
import { ModelBuilder } from './model-mesh.ts';
import { columnAt, silhouetteAltitude, silhouetteOf } from './silhouette.ts';

/** 一面高出眼睛 top 米的墙 */
const wall = (ax: number, ay: number, bx: number, by: number, top: number) =>
  Object.assign(new Float32Array(WALL_STRIDE), [ax, ay, bx, by, -5, top, top]);

const outline = (walls: Float32Array, eyeHeightM = 0) =>
  silhouetteOf(eyeHeightM, {
    walls,
    wallTints: new Uint8Array((walls.length / WALL_STRIDE) * 4),
    wallOwners: Uint32Array.from({ length: walls.length / WALL_STRIDE }, (_, i) => i),
  });

describe('建筑的轮廓', () => {
  it('升到高处后，近处的楼落到视线以下，远处更高的一栋成为轮廓', () => {
    const [near, far] = [wall(-100, 100, 100, 100, 50), wall(-100, 1000, 100, 1000, 300)];
    const both = new Float32Array([...near, ...far]);
    const [low, high] = [outline(both, 2), outline(both, 200)];
    expect(low.owners[0]).toBe(0);
    expect(silhouetteAltitude(low, 0.001)).toBeCloseTo(Math.atan2(48, 100), 3);
    expect(high.owners[0]).toBe(1);
    expect(silhouetteAltitude(high, 0.001)).toBeCloseTo(Math.atan2(100, 1000), 3);
  });

  it('正北 100 m 处的墙，正中最高，两侧随距离降低，墙外没有', () => {
    const tops = outline(wall(-100, 100, 100, 100, 50));
    expect(silhouetteAltitude(tops, 0.001)).toBeCloseTo(Math.atan2(50, 100), 3);
    expect(silhouetteAltitude(tops, 330 * RAD)).toBeCloseTo(
      Math.atan2(50, 100 / Math.cos(30 * RAD)),
      2,
    );
    expect(silhouetteAltitude(tops, 47 * RAD)).toBe(silhouetteAltitude(tops, Math.PI));
    expect(silhouetteAltitude(tops, Math.PI)).toBeCloseTo(-Math.PI / 2);
  });

  it('记下墙面所对的方位，与两端的先后无关', () => {
    const south = [wall(-100, 100, 100, 100, 50), wall(100, 100, -100, 100, 50)];
    for (const each of south) expect(Math.cos(outline(each).facings[0])).toBeCloseTo(-1, 5);
    const west = outline(wall(-80, 100, -80, -100, 50)).facings[columnAt(270 * RAD)];
    expect(west).toBeCloseTo(Math.PI / 2, 5);
  });

  it('不足一列宽的墙也算上，重叠处取较高者', () => {
    const far = outline(wall(5000, 0, 5000, -10, 100));
    expect(Math.max(...far.tops)).toBeCloseTo(0.02, 3);
    const both = new Float32Array([...wall(-9, 90, 9, 90, 9), ...wall(-9, 200, 9, 200, 60)]);
    expect(silhouetteAltitude(outline(both), 0.001)).toBeCloseTo(Math.atan2(60, 200), 3);
  });
});

describe('城市模型的轮廓', () => {
  const shapeOf = (...parts: Parameters<ModelBuilder['add']>) => {
    const builder = new ModelBuilder();
    builder.add(...parts);
    const none = { walls: new Float32Array(), wallTints: new Uint8Array() };
    const models = { shapes: [builder.finish()], grounds: [0, -3] };
    return silhouetteOf(0, { ...none, wallOwners: new Uint32Array() }, models);
  };

  it('与同样大小的墙等高，记下是哪一栋、朝向哪里', () => {
    const box = boxes({ west: -40, south: 100, width: 80, depth: 30, bottom: -3, top: 50 });
    const tops = shapeOf(box, [placed({ owner: 1, groundM: -3 })]);
    const facade = outline(wall(-40, 100, 40, 100, 50));
    for (const azimuth of [0.001, 10 * RAD, 350 * RAD])
      expect(silhouetteAltitude(tops, azimuth)).toBeCloseTo(silhouetteAltitude(facade, azimuth), 3);
    expect(silhouetteAltitude(tops, 30 * RAD)).toBeCloseTo(-Math.PI / 2);
    expect(tops.owners[0]).toBe(1);
    expect(Math.cos(tops.facings[0])).toBeCloseTo(-1, 3);
  });

  it('倾斜的棱由低到高，不当作平顶', () => {
    const slope = {
      positions: Float32Array.of(-50, 200, 0, 50, 200, 0, 50, 200, 100),
      uvs: null,
      features: [0, 0, 0],
      indices: Uint32Array.of(0, 1, 2),
    };
    const tops = shapeOf(slope, [placed()]);
    expect(silhouetteAltitude(tops, Math.atan2(49, 200))).toBeCloseTo(Math.atan2(99, 206), 1);
    expect(silhouetteAltitude(tops, 0.001)).toBeCloseTo(Math.atan2(50, 200), 2);
    expect(silhouetteAltitude(tops, 2 * Math.PI - Math.atan2(40, 200))).toBeCloseTo(0.05, 1);
  });
});

it('亮灯的比例全天连续，深夜最少', () => {
  expect(litShares(0)).toEqual(litShares(24));
  expect(litShares(21)[0]).toBeCloseTo(0.5);
  expect(litShares(3)[0]).toBeLessThan(litShares(22)[0]);
  for (let hour = 0; hour < 24; hour += 0.1) {
    const [now, next] = [litShares(hour), litShares(Math.min(24, hour + 0.1))];
    expect(Math.abs(next[0] - now[0])).toBeLessThan(0.05);
    expect(Math.abs(next[1] - now[1])).toBeLessThan(0.05);
  }
});

it('地标的夜间照明日落点亮，午夜熄灭', () => {
  expect(isFloodlit(18, 0.1)).toBe(false);
  expect(isFloodlit(18, -0.1)).toBe(true);
  expect(isFloodlit(23.9, -0.9)).toBe(true);
  expect(isFloodlit(0.1, -0.9)).toBe(false);
  expect(isFloodlit(5, -0.2)).toBe(false);
  expect(landmarkLampsLit(5, -0.2)).toEqual([0, 1]);
  expect(landmarkLampsLit(18, 0.1)).toEqual([0, 0]);
});
