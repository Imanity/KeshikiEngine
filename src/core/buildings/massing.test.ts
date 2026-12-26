import { describe, expect, it } from 'vitest';
import { type Block, MassBuilder, WALL_STRIDE } from './massing.ts';
import type { Ring } from './outline.ts';

/** 东西长 20 m、南北宽 10 m，离眼睛约 500 m */
const RING: Ring = [
  { x: -10, y: 500 },
  { x: 10, y: 500 },
  { x: 10, y: 510 },
  { x: -10, y: 510 },
];
const block = (change: Partial<Block> = {}): Block => ({
  rings: [RING],
  ground: -2,
  bottomM: 0,
  topM: 12,
  roof: { shape: 'flat' },
  facade: 'windows',
  wallColor: [0.5, 0.5, 0.5],
  roofColor: [0.3, 0.3, 0.3],
  seed: 0.5,
  owner: 0,
  ...change,
});
const build = (...blocks: Block[]) => {
  const builder = new MassBuilder();
  for (const one of blocks) builder.add(one);
  const { walls, roofs, roofNormals, wallTints } = builder.finish();
  const rows = <T extends Float32Array | Int8Array>(data: T, size: number) =>
    Array.from({ length: data.length / size }, (_, i) => [
      ...data.subarray(i * size, (i + 1) * size),
    ]);
  return {
    walls: rows(walls, WALL_STRIDE),
    roofs: rows(roofs, 3),
    normals: rows(roofNormals, 4),
    wallTints,
  };
};
/** 屋顶在水平面上的投影面积 */
const areaOf = (roofs: number[][]) =>
  roofs.reduce((sum, [x, y], i) => {
    if (i % 3) return sum;
    const [[x1, y1], [x2, y2]] = [roofs[i + 1], roofs[i + 2]];
    return sum + Math.abs((x1 - x) * (y2 - y) - (x2 - x) * (y1 - y)) / 2;
  }, 0);

describe('墙面', () => {
  it('四面墙首尾相接，楼层与窗都是整数', () => {
    const { walls, wallTints } = build(block());
    expect(walls).toHaveLength(4);
    expect(wallTints).toHaveLength(16);
    for (const [, , , , bottom, top, , floorM, from, to, ground] of walls) {
      expect(bottom).toBeLessThan(ground);
      expect(top).toBeCloseTo(10);
      expect((top - ground) / floorM).toBeCloseTo(4, 5);
      expect(from).toBe(0);
      expect(to % 1).toBe(0);
    }
  });

  it('瓦片切口处不画墙；悬空的部件从底面开始', () => {
    const cut = RING.map((corner, i) => ({ ...corner, cut: i === 1 }));
    const { walls } = build(block({ rings: [cut], bottomM: 6 }));
    expect(walls).toHaveLength(3);
    for (const wall of walls) expect(wall[4]).toBeCloseTo(4);
  });

  it('近处的墙分段，拼起来仍是整面墙，窗的序号连续', () => {
    const near = RING.map(({ x, y }) => ({ x, y: y - 490 }));
    const { walls } = build(block({ rings: [near] }));
    const lowest = Math.min(...walls.map((wall) => wall[4]));
    const facing = walls.filter(
      ([, y0, , y1, bottom]) => y0 === 10 && y1 === 10 && bottom === lowest,
    );
    expect(facing.length).toBeGreaterThan(5);
    facing.slice(1).forEach((wall, i) => {
      expect(wall[0]).toBeCloseTo(facing[i][2], 5);
      expect(wall[8]).toBeCloseTo(facing[i][9], 5);
    });
    expect(facing[0][0]).toBe(-10);
    expect(facing.at(-1)?.[2]).toBe(10);
  });
});

describe('屋顶', () => {
  it('平屋顶盖满整栋楼，高过眼睛的也画：由高处俯视、机位升高后都看得见', () => {
    expect(areaOf(build(block()).roofs)).toBeCloseTo(200);
    expect(areaOf(build(block({ ground: -50 })).roofs)).toBeCloseTo(200);
  });

  it.each(['gabled', 'skillion', 'gambrel', 'round', 'pyramidal', 'hipped', 'dome', 'mansard'])(
    '%s：盖满占地，不高于楼高，朝上',
    (shape) => {
      const { roofs, normals } = build(block({ roof: { shape, heightM: 4 } }));
      expect(areaOf(roofs)).toBeCloseTo(200, 1);
      const heights = roofs.map(([, , z]) => z);
      expect(Math.max(...heights)).toBeCloseTo(10, 5);
      expect(Math.min(...heights)).toBeCloseTo(6, 5);
      for (const [, , up] of normals) expect(up).toBeGreaterThan(0);
    },
  );

  it('山墙高到屋脊，屋脊沿长边', () => {
    const { walls, roofs } = build(block({ roof: { shape: 'gabled', heightM: 4 } }));
    const ridge = roofs.filter(([, , z]) => z > 9.99);
    for (const [, y] of ridge) expect(y).toBeCloseTo(505);
    const gables = walls.filter(([, , , , low, a, b]) => low > 5.9 && Math.max(a, b) > 9.9);
    // 东西两侧各由屋脊分成两段
    expect(gables).toHaveLength(4);
    for (const [x0, , x1] of gables) expect(Math.abs(x0)).toBe(Math.abs(x1));
  });

  it('天井不盖屋顶', () => {
    const yard: Ring = [
      { x: -2, y: 503 },
      { x: -2, y: 507 },
      { x: 2, y: 507 },
      { x: 2, y: 503 },
    ];
    const { roofs, walls } = build(block({ ground: -50, rings: [RING, yard] }));
    expect(areaOf(roofs)).toBeCloseTo(200 - 16);
    expect(walls).toHaveLength(8);
  });
});
