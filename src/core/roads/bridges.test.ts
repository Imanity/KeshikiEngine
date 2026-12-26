import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../math/vec3.ts';
import { addBridge, type DeckPoint, type Emit } from './bridge-shape.ts';
import { packTowers, unpackTowers } from './bridge-towers.ts';
import { addCableBridges, type BridgeLights } from './cable-shape.ts';
import { findMainSpans, type LocalTower, proportionsOf } from './main-spans.ts';
import type { Spans } from './spans.ts';

interface Face {
  corners: Vec3[];
  normal: Vec3;
  facade?: string;
}

const collect = (draw: (emit: Emit) => void) => {
  const faces: Face[] = [];
  draw((a, b, c, normal, _color, facade) => faces.push({ corners: [a, b, c], normal, facade }));
  return faces;
};

const NO_LIGHTS: BridgeLights = { onCable: () => {}, onTower: () => {} };

const areaOf = ({ corners: [a, b, c] }: Face) => {
  const [u, v] = [b, c].map((p) => p.map((value, i) => value - a[i]));
  return (
    Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2
  );
};
const total = (faces: Face[]) => faces.reduce((sum, face) => sum + areaOf(face), 0);

describe('桥的形体', () => {
  const deck = (hung = false): DeckPoint[] =>
    Array.from({ length: 11 }, (_, i) => ({ x: 20 * i, y: 500, z: 10, ground: 0, hung }));
  const shape = { halfWidthM: 5, onFoot: false, surface: 'twoWay' as const };

  it('桥面朝上，连同标线恰好铺满全宽', () => {
    const top = collect((emit) => addBridge(emit, deck(), shape, true)).filter(
      ({ facade }) => facade === 'deck',
    );
    expect(total(top)).toBeCloseTo(200 * 10, 3);
    for (const { normal } of top) expect(normal).toEqual([0, 0, 1]);
  });

  it('远处的标线看不见，不画', () => {
    const count = (y: number) =>
      collect((emit) =>
        addBridge(
          emit,
          deck().map((point) => ({ ...point, y })),
          shape,
        ),
      ).length;
    expect(count(2_000)).toBeLessThan(0.6 * count(100));
  });

  it('桥墩伸到地面以下；由缆索吊着的一段没有桥墩', () => {
    const lowest = (faces: Face[]) =>
      Math.min(...faces.flatMap(({ corners }) => corners.map(([, , z]) => z)));
    expect(lowest(collect((emit) => addBridge(emit, deck(), shape)))).toBeLessThan(0);
    expect(lowest(collect((emit) => addBridge(emit, deck(true), shape)))).toBeGreaterThan(5);
  });
});

it('桥塔的清单存取后不变', () => {
  const tower = { latitude: 0.6, longitude: 2, heightM: 226, halfWidthM: 14 };
  const [first, second] = unpackTowers(
    JSON.parse(
      packTowers([
        { ...tower, kind: 'suspension' },
        { ...tower, kind: null },
      ]),
    ),
  );
  expect(first).toMatchObject({ heightM: 226, halfWidthM: 14, kind: 'suspension' });
  expect(first.latitude).toBeCloseTo(0.6, 6);
  expect(second.kind).toBeNull();
});

describe('大桥的比例', () => {
  it('明石海峡大桥：塔高 298 m、主跨 1991 m，桥面离水面约 71–97 m', () => {
    const { suspended, deckM } = proportionsOf(1991, 298, 'suspension');
    expect(suspended).toBe(true);
    expect(deckM).toBeGreaterThan(70);
    expect(deckM).toBeLessThan(98);
  });

  it('昂船洲大桥：塔高 298 m、主跨 1018 m，桥面离水面约 73–80 m', () => {
    const { suspended, deckM } = proportionsOf(1018, 298, 'stayed');
    expect(suspended).toBe(false);
    expect(Math.abs(deckM - 75)).toBeLessThan(20);
  });

  it('地图把彩虹桥标成斜拉桥，但塔不够高，仍认作悬索桥', () => {
    expect(proportionsOf(570, 126, 'stayed').suspended).toBe(true);
  });

  it('不知道塔高时由跨度推算，塔顶总高出桥面', () => {
    const { deckM, riseM } = proportionsOf(400, 0, 'stayed');
    expect(deckM).toBeGreaterThan(10);
    expect(riseM).toBeGreaterThan(60);
  });
});

/** 沿东西方向的一座直桥，每 20 m 一个节点 */
const LENGTH_M = 1_400;
const COUNT = LENGTH_M / 20 + 1;
const bridge: Spans = {
  nodes: Array.from({ length: COUNT }, (_, i) => ({
    x: 0,
    y: 0,
    grounded: i === 0 || i === COUNT - 1,
    onFoot: false,
    over: null,
    layer: 1,
    links: [i - 1, i + 1].filter((to) => to >= 0 && to < COUNT).map((to) => ({ to, lengthM: 20 })),
  })),
  spans: [
    {
      nodes: Array.from({ length: COUNT }, (_, i) => i),
      halfWidthM: 10,
      onFoot: false,
      surface: 'twoWay',
    },
  ],
};
const positions = bridge.nodes.map((_, i) => ({ x: 20 * i, y: 2_000 }));
const towerAt = (x: number, options: Partial<LocalTower> = {}): LocalTower => ({
  x,
  y: 2_000,
  ground: 0,
  heightM: 150,
  halfWidthM: 0,
  kind: 'suspension',
  ...options,
});

describe('桥塔之间的主跨', () => {
  it('相邻两座塔之间为一跨，隔着一座的不算', () => {
    const found = findMainSpans(bridge, positions, [towerAt(300), towerAt(700), towerAt(1_100)]);
    expect(found.map(({ lengthM }) => lengthM)).toEqual([400, 400]);
    expect(found[0].paths).toEqual([Array.from({ length: 21 }, (_, i) => 15 + i)]);
  });

  it('不在桥边的塔不算；只有一座塔时没有主跨', () => {
    const away = towerAt(700, { y: 2_200 });
    expect(findMainSpans(bridge, positions, [towerAt(300), away])).toEqual([]);
    expect(findMainSpans(bridge, positions, [towerAt(300)])).toEqual([]);
  });

  it('塔的两条腿立在桥面以外；轮廓很窄的斜拉桥塔只有一条', () => {
    const [wide] = findMainSpans(bridge, positions, [towerAt(300), towerAt(1_100)]);
    expect(wide.from.halfWidthM).toBeGreaterThan(10);
    const thin = { halfWidthM: 4, kind: 'stayed' as const };
    const [narrow] = findMainSpans(bridge, positions, [towerAt(300, thin), towerAt(700, thin)]);
    expect(narrow.from.halfWidthM).toBe(0);
  });

  it('主缆由塔顶垂到桥面以上，不穿过桥面', () => {
    const spans = findMainSpans(bridge, positions, [towerAt(300), towerAt(1_100)]);
    const { deckM } = spans[0];
    const drawn = collect((emit) =>
      addCableBridges(
        emit,
        spans,
        () => deckM,
        () => true,
        NO_LIGHTS,
      ),
    );
    const heights = drawn.flatMap(({ corners }) => corners.map(([, , z]) => z));
    // 主缆有粗细，略高出塔顶
    expect(Math.abs(Math.max(...heights) - 150)).toBeLessThan(1);
    expect(Math.min(...heights)).toBeGreaterThan(deckM - 1);
    const [cableAtMiddle] = drawn
      .flatMap(({ corners }) => corners)
      .filter(([x]) => Math.abs(x - 700) < 12)
      .toSorted((a, b) => b[2] - a[2]);
    expect(cableAtMiddle[2] - deckM).toBeLessThan(6);
  });

  it('灯沿两根主缆排开，两座塔的四条腿顶上各有一盏障碍灯', () => {
    const spans = findMainSpans(bridge, positions, [towerAt(300), towerAt(1_100)]);
    const { deckM } = spans[0];
    const [cables, tops]: Vec3[][] = [[], []];
    const lights: BridgeLights = {
      onCable: (at) => cables.push(at),
      onTower: (at) => tops.push(at),
    };
    addCableBridges(
      () => {},
      spans,
      () => deckM,
      () => true,
      lights,
    );
    // 主跨 800 m，两侧各有一段边跨；两根主缆，每 7.5 m 一盏
    const main = cables.filter(([x]) => x > 300 && x < 1_100);
    expect(main.length).toBeCloseTo((2 * 800) / 7.5, -1);
    for (const [, , z] of cables) expect(z).toBeGreaterThan(deckM);
    expect(tops).toHaveLength(4);
    for (const [, , z] of tops) expect(z).toBeCloseTo(150, 0);
  });

  it('地图上已画出的桥塔不再重复', () => {
    const spans = findMainSpans(bridge, positions, [towerAt(300), towerAt(1_100)]);
    const count = (built: boolean) =>
      collect((emit) =>
        addCableBridges(
          emit,
          spans,
          () => 60,
          () => built,
          NO_LIGHTS,
        ),
      ).length;
    expect(count(false)).toBeGreaterThan(count(true));
  });
});
