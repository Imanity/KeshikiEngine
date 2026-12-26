import { expect, it } from 'vitest';
import { MassBuilder } from './massing.ts';
import { bySector, countWithin } from './sectors.ts';

/** 边长 20 m、高 30 m 的一栋楼 */
const block = (x: number, y: number, owner: number) => ({
  rings: [
    [
      [x, y],
      [x + 20, y],
      [x + 20, y + 20],
      [x, y + 20],
    ].map(([px, py]) => ({ x: px, y: py })),
  ],
  ground: 0,
  bottomM: 0,
  topM: 30,
  roof: { shape: 'flat' },
  facade: 'windows' as const,
  wallColor: [0.1 * owner, 0.2, 0.3],
  roofColor: [0.3, 0.1 * owner, 0.1],
  seed: 0.5,
  owner,
});

const builder = new MassBuilder();
const PLACES = [
  [500, 500],
  [30, 30],
  [-900, 100],
  [510, 540],
  [100, -3_000],
];
PLACES.forEach(([x, y], owner) => {
  builder.add(block(x, y, owner));
});
const original = builder.finish();
const sorted = bySector(original);

it('只改变先后，不增不减，颜色与归属仍跟着各自的墙', () => {
  const wallsOf = ({ walls, wallTints, wallOwners }: typeof original) =>
    Array.from({ length: wallOwners.length }, (_, i) =>
      [
        ...walls.subarray(12 * i, 12 * i + 12),
        ...wallTints.subarray(4 * i, 4 * i + 4),
        wallOwners[i],
      ].join(),
    ).toSorted();
  const roofsOf = ({ roofs, roofNormals, roofTints }: typeof original) =>
    Array.from({ length: roofs.length / 9 }, (_, i) =>
      [
        ...roofs.subarray(9 * i, 9 * i + 9),
        ...roofNormals.subarray(12 * i, 12 * i + 12),
        ...roofTints.subarray(12 * i, 12 * i + 12),
      ].join(),
    ).toSorted();
  expect(wallsOf(sorted)).toEqual(wallsOf(original));
  expect(roofsOf(sorted)).toEqual(roofsOf(original));
});

it('各块首尾相接，盖满全部；相邻的楼在同一块，球把其中的墙都包住', () => {
  const { sectors, walls, wallOwners, roofs } = sorted;
  expect(sectors).toHaveLength(4);
  let [wall, roof] = [0, 0];
  for (const sector of sectors) {
    expect([sector.walls[0], sector.roofs[0]]).toEqual([wall, roof]);
    wall += sector.walls[1];
    roof += sector.roofs[1];
    const { center, radiusM } = sector;
    for (let i = sector.walls[0]; i < wall; i++) {
      const [ax, ay, , , low, high] = walls.subarray(12 * i, 12 * i + 12);
      for (const z of [low, high])
        expect(Math.hypot(ax - center[0], ay - center[1], z - center[2])).toBeLessThanOrEqual(
          radiusM + 1e-3,
        );
    }
  }
  expect([wall, roof]).toEqual([wallOwners.length, roofs.length / 9]);
  const sectorOf = (owner: number) => {
    const at = wallOwners.indexOf(owner);
    return sectors.findIndex(({ walls: [first, count] }) => at >= first && at < first + count);
  };
  expect(sectorOf(0)).toBe(sectorOf(3));
});

it('站在原点只看得见朝向自己的墙；走开以后，凡是朝向眼睛的都在其中', () => {
  const { sectors, walls, wallReaches } = sorted;
  for (const [x, y] of [
    [0, 0],
    [120, -80],
    [-400, 300],
  ]) {
    const away = Math.hypot(x, y);
    for (const { walls: range } of sectors) {
      const count = countWithin(wallReaches, range, away);
      if (away === 0) expect(count).toBeLessThan(range[1]);
      for (let i = range[0] + count; i < range[0] + range[1]; i++) {
        const [ax, ay, bx, by] = walls.subarray(12 * i, 12 * i + 4);
        // 外侧在右边；眼睛在内侧时看不见
        expect((x - ax) * (by - ay) - (y - ay) * (bx - ax)).toBeLessThanOrEqual(0);
      }
    }
  }
});

it('高过眼睛的平屋顶看不见，低处的都在其中', () => {
  const { sectors, roofHeights } = sorted;
  const visible = (heightM: number) =>
    sectors.reduce((sum, { roofs }) => sum + countWithin(roofHeights, roofs, heightM), 0);
  expect(visible(29)).toBe(0);
  expect(visible(31)).toBe(roofHeights.length);
});

it('略有坡度的桥面，站在哪里都不会漏掉看得见的', () => {
  const deck = new MassBuilder();
  // 向东每米升高 5 cm，离原点 100–200 m
  deck.addFace([100, 0, 10], [200, 0, 15], [200, 20, 15], [0, 0, 1], [0.1, 0.1, 0.1]);
  const { roofHeights } = bySector(deck.finish());
  const isDrawn = (heightM: number) => countWithin(roofHeights, [0, 1], heightM) === 1;
  // 往回走 350 m 时，桥面所在的平面低到 −12.5 m
  expect(isDrawn(-12.4)).toBe(true);
  expect(isDrawn(-30)).toBe(false);
});
