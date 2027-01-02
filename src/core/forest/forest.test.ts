import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { encodeLevel, LEVEL_SIZE, levelWindow, smoothGroundAt } from '../terrain/ground-levels.ts';
import { metersPerPixel, positionIn, toMercator } from '../terrain/mercator.ts';
import { STANDING } from '../terrain/skyline.ts';
import {
  COVER_SIZE,
  CROWN_REACH_M,
  coverWindow,
  HEIGHT_SIZE,
  heightFrom,
  STAND_REACH_M,
  TYPICAL_HEIGHT_M,
} from './canopy.ts';
import { type ForestSources, growForest } from './forest.ts';
import { forestTypeAt, isBareInWinter } from './forest-type.ts';
import { leafDatesAt, leafDatesOf, leaflessDays, leavesAt, PER_METER } from './leaf-calendar.ts';
import { TREE, TREE_STRIDE } from './planting.ts';
import { closenessAt, meterForest } from './shade.ts';
import { treetopsOver } from './tree-line.ts';
import {
  BROADLEAF,
  CONIFER,
  CROWN_MARGIN,
  CROWNS,
  growTree,
  LOOKS,
  TREE_VERTEX_STRIDE,
} from './tree-shape.ts';

const HOME = { latitude: 36 * RAD, longitude: 138 * RAD };
const window = levelWindow(HOME.latitude, HOME.longitude, 12);
/** 海拔处处 500 m */
const LEVEL = encodeLevel(
  {
    ...window,
    spacingM: metersPerPixel(HOME.latitude, 12),
    elevations: new Float32Array(LEVEL_SIZE ** 2).fill(500),
  },
  500,
);
const [HOME_COLUMN] = positionIn(coverWindow(window), ...toMercator(HOME.latitude, HOME.longitude));

/** 东边 fromM 米以外都是树林 */
const woodsEastOf = (fromM: number) => {
  const cell = LEVEL.spacingM / 2;
  const edge = HOME_COLUMN + fromM / cell;
  const trees = Uint8Array.from({ length: COVER_SIZE ** 2 }, (_, i) =>
    Number(i % COVER_SIZE >= edge),
  );
  return { window: coverWindow(window), trees };
};
const SOURCES: ForestSources = {
  cover: woodsEastOf(60),
  surface: null,
  type: { conifer: 0.5, deciduous: 1 },
  colorAt: () => [50, 80, 40],
  roads: null,
  town: null,
};
const grow = (change: Partial<ForestSources> = {}) => {
  const forest = growForest(HOME, LEVEL, { ...SOURCES, ...change });
  if (!forest) throw new Error('没有树林');
  return forest;
};
const treesOf = ({ trees }: { trees: Float32Array }) =>
  Array.from({ length: trees.length / TREE_STRIDE }, (_, i) =>
    trees.subarray(i * TREE_STRIDE, (i + 1) * TREE_STRIDE),
  );
const awayOf = (tree: Float32Array) => Math.hypot(tree[TREE.east], tree[TREE.north]);

describe('种树', () => {
  const forest = grow();
  const trees = treesOf(forest);

  it('只种在林地里，由近到远排列', () => {
    expect(forest.nearCount).toBeGreaterThan(5_000);
    expect(Math.min(...trees.map((tree) => tree[TREE.east]))).toBeGreaterThan(55);
    const away = trees.map(awayOf);
    expect(away.every((distance, i) => i === 0 || distance > away[i - 1] - 1e-3)).toBe(true);
    expect(away[forest.nearCount - 1]).toBeLessThan(STAND_REACH_M);
    expect(away[away.length - 1]).toBeLessThan(CROWN_REACH_M);
  });

  it('密度与成熟林相当，每公顷约 330 棵', () => {
    const inside = trees.filter(
      ([east, north]) => east > 100 && east < 200 && Math.abs(north) < 200,
    );
    expect(inside.length / 4).toBeGreaterThan(280);
    expect(inside.length / 4).toBeLessThan(380);
  });

  it('换个机位，同一处仍是同一棵树', () => {
    const [x, y] = toMercator(HOME.latitude, HOME.longitude);
    const moved = { latitude: HOME.latitude, longitude: HOME.longitude + 1.5e-5 };
    const [movedX] = toMercator(moved.latitude, moved.longitude);
    expect(y).toBeGreaterThan(0);
    const other = growForest(moved, LEVEL, SOURCES);
    const shift = (movedX - x) * 40_075_016.686 * Math.cos(HOME.latitude);
    const near = trees.filter((tree) => awayOf(tree) < 200);
    const all = treesOf(other ?? forest);
    for (const tree of near.slice(0, 40)) {
      const same = all.some(
        (o) =>
          Math.abs(o[TREE.east] + shift - tree[TREE.east]) < 0.5 &&
          Math.abs(o[TREE.north] - tree[TREE.north]) < 0.5,
      );
      expect(same).toBe(true);
    }
  });

  it('避开道路与楼', () => {
    const walls = new Float32Array(12);
    walls.set([150, -100, 150, 100]);
    const cleared = treesOf(grow({ town: { site: HOME, walls } }));
    const beside = ([east, north]: Float32Array) =>
      Math.abs(east - 150) < 2 && Math.abs(north) < 95;
    expect(trees.some(beside)).toBe(true);
    expect(cleared.some(beside)).toBe(false);
  });

  it('针叶树的比例大致如所给', () => {
    for (const coniferShare of [0.05, 0.5, 0.95]) {
      const kinds = treesOf(grow({ type: { conifer: coniferShare, deciduous: 1 } })).map(
        (tree) => tree[TREE.kind],
      );
      const share = kinds.filter((kind) => kind === CONIFER).length / kinds.length;
      expect(Math.abs(share - coniferShare)).toBeLessThan(0.12);
    }
  });
});

describe('林冠', () => {
  it('近处的地面不抬高，远处抬到林冠；树根仍在原来的地面上', () => {
    const { surface, trees } = grow();
    const cell = LEVEL.spacingM;
    const at = (eastM: number) => {
      const longitude = HOME.longitude + eastM / (6_378_137 * Math.cos(HOME.latitude));
      return smoothGroundAt([{ ...LEVEL, ...surface }], HOME.latitude, longitude);
    };
    expect(at(STAND_REACH_M - 2 * cell)).toBeCloseTo(0, 1);
    expect(at(CROWN_REACH_M + 4 * cell)).toBeGreaterThan(0.7 * TYPICAL_HEIGHT_M - 9);
    const far = treesOf({ trees }).find((tree) => awayOf(tree) > 1_000) as Float32Array;
    expect(far[TREE.sunkM]).toBeGreaterThan(5);
  });

  it('树高由两种高程之差推算', () => {
    expect(heightFrom(Number.NaN)).toBe(TYPICAL_HEIGHT_M);
    expect(heightFrom(0)).toBeCloseTo(13.3);
    expect(heightFrom(20)).toBeCloseTo(28.7);
    expect(heightFrom(500)).toBe(70);
    const { heightM, measured } = grow({ surface: new Float32Array(HEIGHT_SIZE ** 2).fill(520) });
    expect(measured).toBe(true);
    expect(heightM).toBeCloseTo(28.7, 0);
  });

  it('没有树的地方不必画', () => {
    const cover = { ...SOURCES.cover, trees: new Uint8Array(COVER_SIZE ** 2) };
    expect(growForest(HOME, LEVEL, { ...SOURCES, cover })).toBeNull();
  });
});

describe('树梢的轮廓', () => {
  const viewpoint = { ...HOME, ...STANDING, elevationM: 500 };
  /** 树冠比地面高 8.7 m，即林冠约 20 m */
  const surface = new Float32Array(HEIGHT_SIZE ** 2).fill(508.7);
  const tops = treetopsOver(grow({ surface }), viewpoint, () => 500, 3600);

  it('东边的林子挡住低处的天空，西边没有树', () => {
    const east = Math.max(...tops.subarray(850, 950)) / RAD;
    // 60 m 外、约 20 m 高的林子
    expect(east).toBeGreaterThan(10);
    expect(east).toBeLessThan(20);
    expect(tops[2700]).toBeCloseTo(-Math.PI / 2);
  });

  it('一棵树：正对树干处最高，两侧渐低', () => {
    const tree = new Float32Array(TREE_STRIDE);
    tree[TREE.north] = 50;
    tree[TREE.heightM] = 22;
    tree[TREE.crowding] = 1;
    tree[TREE.width] = 1;
    const alone = treetopsOver({ site: HOME, trees: tree }, viewpoint, () => 500, 3600);
    expect(alone[0]).toBeCloseTo(Math.atan2(20, 50), 3);
    const half = Math.asin((CROWNS[0].radius * 22) / 50) / RAD;
    expect(alone[Math.floor(10 * half)]).toBeLessThan(alone[0]);
    expect(alone[Math.ceil(10 * half) + 1]).toBeCloseTo(-Math.PI / 2);
  });

  it('眼睛在枝叶之中的树不算挡住；站在树冠底下、或由高处俯看时照常', () => {
    // 孤立的阔叶树，20 m 高：树冠由 4 m 高处开始，半径 7.2 m
    const isBlocked = (awayM: number, { sunkM = 0, eyeHeightM = STANDING.eyeHeightM } = {}) => {
      const tree = new Float32Array(TREE_STRIDE);
      tree[TREE.north] = awayM;
      tree[TREE.heightM] = 20;
      tree[TREE.sunkM] = sunkM;
      tree[TREE.kind] = BROADLEAF;
      tree[TREE.width] = 1;
      const eye = { ...viewpoint, eyeHeightM };
      return treetopsOver({ site: HOME, trees: tree }, eye, () => 500, 360)[0] > -1.5;
    };
    expect(isBlocked(5)).toBe(true);
    // 树根放低以后，枝叶垂到眼前
    expect(isBlocked(5, { sunkM: 4 })).toBe(false);
    expect(isBlocked(10, { sunkM: 4 })).toBe(false);
    expect(isBlocked(12, { sunkM: 4 })).toBe(true);
    expect(isBlocked(5, { eyeHeightM: 12 })).toBe(false);
    expect(isBlocked(5, { eyeHeightM: 30 })).toBe(true);
  });
});

it('林型取自附近注明了的格子，没有时按纬度', () => {
  const size = 32;
  const pixels = new Uint8Array(4 * size * size).fill(255);
  expect(forestTypeAt(pixels, size, [16, 16], 68 * RAD).conifer).toBeGreaterThan(0.8);
  expect(forestTypeAt(pixels, size, [16, 16], 5 * RAD).conifer).toBeLessThan(0.1);
  pixels.set([150, 250, 150, 255], 4 * (16 * size + 20));
  expect(forestTypeAt(pixels, size, [16, 16], 68 * RAD).conifer).toBeLessThan(0.1);
});

it('佛蒙特的阔叶树冬天全都落叶，东京与屋久岛还有常绿的', () => {
  expect([44, 35.7, 30.3].map((degrees) => isBareInWinter(degrees * RAD))).toEqual([
    true,
    false,
    false,
  ]);
});

it('落叶树的时节随纬度与海拔推移', () => {
  const at = (date: string, latitudeDeg: number, elevationM = 0) => {
    const { sinceFall, untilOut } = leaflessDays(Date.parse(date), latitudeDeg * RAD);
    return Math.min(
      sinceFall - PER_METER.leafFall * elevationM,
      untilOut + PER_METER.leafOut * elevationM,
    );
  };
  // 哈佛森林的平均：第 136 天长叶，第 293 天落叶
  expect(at('2026-10-20T00:00Z', 42.54, 350)).toBeCloseTo(0, 0);
  expect(at('2026-05-16T00:00Z', 42.54, 350)).toBeCloseTo(0, 0);
  expect(at('2026-07-20T00:00Z', 42.54, 350)).toBeLessThan(-60);
  // 越过新年仍连在一起；平年与闰年平均相差四分之一天
  expect(
    Math.abs(at('2027-01-01T00:00Z', 42.54) - at('2026-12-31T00:00Z', 42.54) - 1),
  ).toBeLessThan(0.3);
  // 上高地十月下旬落叶，五月下旬长叶
  expect(Math.abs(at('2026-10-22T00:00Z', 36.25, 1500))).toBeLessThan(3);
  expect(Math.abs(at('2026-05-24T00:00Z', 36.25, 1500))).toBeLessThan(3);
});

it('单独的一棵树：春天长出绿叶，秋天先变黄再落尽', () => {
  // 北海道十胜川下游
  const dates = leafDatesAt(42.8 * RAD, 7);
  const on = (date: string) => leavesAt(Date.parse(`${date}T00:00Z`), dates);
  expect(on('2026-02-01')).toEqual({ share: 0, turned: 0 });
  expect(on('2019-04-01')).toEqual({ share: 0, turned: 0 });
  expect(on('2026-07-10')).toEqual({ share: 1, turned: 0 });
  const [sprouting, falling] = [on('2026-05-12'), on('2026-10-22')];
  for (const { share } of [sprouting, falling]) {
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.8);
  }
  expect(sprouting.turned).toBe(0);
  expect(falling.turned).toBe(1);
  expect(on('2026-11-20').share).toBe(0);
});

it('南半球的树按登记的日期，冬天在年中', () => {
  const dates = leafDatesOf({ out: '10-05', fall: '05-01' });
  const on = (date: string) => leavesAt(Date.parse(`${date}T00:00Z`), dates);
  expect(on('2026-01-10')).toEqual({ share: 1, turned: 0 });
  expect(on('2026-12-31')).toEqual({ share: 1, turned: 0 });
  expect(on('2026-07-10').share).toBe(0);
  expect(on('2026-04-25').turned).toBe(1);
  expect(on('2026-05-01').share).toBeCloseTo(0.5, 1);
  expect(on('2026-10-05').share).toBeCloseTo(0.5, 1);
  expect(on('2026-10-08').turned).toBe(0);
});

describe('树形', () => {
  it.each([CONIFER, BROADLEAF])('枝叶大致在给定的树冠以内', (kind) => {
    for (const crown of [2 * kind, 2 * kind + 1])
      for (let look = 0; look < LOOKS; look++) {
        const { vertices, indices } = growTree(crown, look);
        const count = vertices.length / TREE_VERTEX_STRIDE;
        expect(Math.max(...indices)).toBeLessThan(count);
        let [widest, highest, lowestLeaf] = [0, 0, 1];
        for (let i = 0; i < vertices.length; i += TREE_VERTEX_STRIDE) {
          widest = Math.max(widest, Math.hypot(vertices[i], vertices[i + 1]));
          highest = Math.max(highest, vertices[i + 2]);
          if (vertices[i + 6] >= 0) lowestLeaf = Math.min(lowestLeaf, vertices[i + 2]);
        }
        const { radius, droop } = CROWNS[crown];
        expect(lowestLeaf).toBeGreaterThan(droop);
        expect(widest / radius).toBeGreaterThan(0.75);
        expect(widest / radius).toBeLessThan(CROWN_MARGIN);
        expect(highest).toBeGreaterThan(0.93);
        expect(highest).toBeLessThan(1.12);
      }
  });
});

describe('林中的光线', () => {
  it('离树林远处为 0，林中接近 1', () => {
    const forest = grow();
    const eastward = (east: number) => ({
      ...HOME,
      longitude: HOME.longitude + east / (6_378_137 * Math.cos(HOME.latitude)),
    });
    expect(closenessAt(forest, eastward(-60))).toBe(0);
    expect(closenessAt(forest, eastward(200))).toBeGreaterThan(0.8);
    // 数据范围以外
    expect(closenessAt(forest, eastward(1e6))).toBe(0);
  });

  it('白天按树的多少计入测光，入夜后不计', () => {
    const noon = meterForest(1, 80_000, 15_000);
    expect(noon.share).toBeGreaterThan(0.5);
    // 林中比照不到太阳的开阔地还暗
    expect(noon.luminance).toBeLessThan((0.18 * 15_000) / Math.PI);
    expect(meterForest(0, 80_000, 15_000).share).toBe(0);
    expect(meterForest(1, 0, 0.002).share).toBe(0);
  });
});
