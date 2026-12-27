import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../math/vec3.ts';
import { carriedNodes, lampsOnLandmark, uncarried } from './landmark-decks.ts';
import type { Span, SpanNode } from './spans.ts';

const node: SpanNode = {
  x: 0,
  y: 0,
  grounded: false,
  onFoot: false,
  over: null,
  layer: 1,
  links: [],
};
const span = (nodes: number[]): Span => ({
  nodes,
  halfWidthM: 4,
  onFoot: false,
  surface: 'oneWay',
});
/** 由西向东、每 20 m 升高 1 m 的桥面 */
const line: Vec3[] = [
  [0, 0, 10],
  [200, 0, 20],
];

describe('地标自带的桥面', () => {
  it('落在桥面上的节点取模型的高度，从桥下穿过的不算', () => {
    const along = Array.from({ length: 16 }, (_, i) => ({ x: 20 * i - 40, y: 5 }));
    const under = Array.from({ length: 9 }, (_, i) => ({ x: 100, y: 20 * i - 80 }));
    const places = [...along, ...under];
    const [bridge, crossing] = [along.map((_, i) => i), under.map((_, i) => 16 + i)];
    const spans = { nodes: places.map(() => node), spans: [span(bridge), span(crossing)] };
    const carried = carriedNodes(spans, places, [{ besideM: 10, line }]);
    expect([...carried.keys()]).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(carried.get(2)).toBeCloseTo(10);
    expect(carried.get(7)).toBeCloseTo(15);
    expect(uncarried(bridge, carried)).toEqual([
      [0, 1, 2],
      [12, 13, 14, 15],
    ]);
    expect(uncarried(crossing, carried)).toEqual([crossing]);
  });

  it('双臂路灯沿中线等距排开，跟着桥面升高', () => {
    const lamps = lampsOnLandmark({
      besideM: 10,
      line: [line[0], [50, 0, 12.5], line[1]],
      lamps: { firstM: 20, everyM: 40, heightM: 8, armM: 2 },
    });
    expect(lamps.map(({ x, y }) => [Math.round(x), Math.round(y)])).toEqual(
      [20, 60, 100, 140, 180].flatMap((x) => [
        [x, 2],
        [x, -2],
      ]),
    );
    for (const { x, z, pole } of lamps) {
      expect(z).toBeCloseTo(10 + x / 20 + 8);
      expect(pole[1]).toBe(0);
    }
    const gap = { firstM: 20, everyM: 40, heightM: 8, armM: 2 };
    const lit = lampsOnLandmark({ besideM: 10, line, lamps: { ...gap, darkM: [50, 150] } });
    expect(lit.map(({ x }) => Math.round(x))).toEqual([20, 20, 180, 180]);
    expect(lampsOnLandmark({ besideM: 10, line })).toEqual([]);
  });

  it('不等距的路灯逐根给出', () => {
    const lamps = { atM: [12, 95, 180], heightM: 8, armM: 12 };
    const lit = lampsOnLandmark({ besideM: 15, line, lamps });
    expect(lit.map(({ x, y }) => [Math.round(x), Math.round(y)])).toEqual(
      [12, 95, 180].flatMap((x) => [
        [x, 12],
        [x, -12],
      ]),
    );
  });
});
