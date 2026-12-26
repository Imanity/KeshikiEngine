import { describe, expect, it } from 'vitest';
import { metersPerPixel, toMercator, worldSize } from '../terrain/mercator.ts';
import { deckHeights } from './deck-heights.ts';
import type { MapLine, RoadLine } from './road-line.ts';
import { findSpans, groundLines } from './spans.ts';

const LATITUDE = 0.6;
const ORIGIN = toMercator(LATITUDE, 2);
const PER_M = 1 / (metersPerPixel(LATITUDE, 0) * worldSize(0));

/** 端点以米计的一段路，deckLayer 为 0 时在地面上 */
const road = (
  deckLayer: number,
  points: [number, number][],
  options: Partial<RoadLine> = {},
): RoadLine => ({
  points: points.map(([x, y]) => [ORIGIN[0] + x * PER_M, ORIGIN[1] + y * PER_M]),
  halfWidthM: 4,
  surface: 'plain',
  onFoot: false,
  deckLayer,
  ...options,
});

const westRoad = road(0, [
  [-100, 0],
  [0, 0],
]);
/** 两端接着地面上的路 */
const crossing = (lengthM: number, deckLayer = 1, options: Partial<RoadLine> = {}) => [
  westRoad,
  road(
    deckLayer,
    [
      [0, 0],
      [lengthM, 0],
    ],
    options,
  ),
  road(0, [
    [lengthM, 0],
    [lengthM + 100, 0],
  ]),
];

describe('找出桥', () => {
  it('短得像涵洞的桥按地面上的路画', () => {
    const lines = crossing(12);
    expect(groundLines(lines, LATITUDE)).toEqual(lines);
    expect(findSpans(lines, LATITUDE).spans).toEqual([]);
  });

  it('分成几小段的桥合起来看，相接处是同一个节点', () => {
    const lines = [
      road(1, [
        [0, 0],
        [15, 0],
      ]),
      road(1, [
        [15.2, 0],
        [30, 0],
      ]),
    ];
    const { spans } = findSpans(lines, LATITUDE);
    expect(spans).toHaveLength(2);
    expect(spans[1].nodes[0]).toBe(spans[0].nodes.at(-1));
    expect(groundLines(lines, LATITUDE)).toEqual([]);
  });

  it('只有接着地面道路的一端落地，长的段落细分', () => {
    const { nodes, spans } = findSpans(crossing(200).slice(0, 2), LATITUDE);
    expect(spans[0].nodes).toHaveLength(11);
    expect(nodes.map(({ grounded }) => grounded)).toEqual([true, ...Array(10).fill(false)]);
  });
});

describe('推算桥面的高度', () => {
  const heightsOf = (lines: RoadLine[], groundAt: (i: number) => number = () => 0) => {
    const { nodes, spans } = findSpans(lines, LATITUDE);
    const heights = deckHeights(
      nodes,
      nodes.map((_, i) => groundAt(i)),
    );
    return spans[0].nodes.map((i) => heights[i]);
  };

  it('两端落地，中间的净空过得了车，坡度不超过 5%', () => {
    const heights = heightsOf(crossing(600));
    expect(heights[0]).toBeLessThan(0.5);
    expect(heights.at(-1)).toBeLessThan(0.5);
    expect(Math.max(...heights)).toBeGreaterThan(6.5);
    for (let i = 1; i < heights.length; i++)
      expect(Math.abs(heights[i] - heights[i - 1])).toBeLessThan(0.05 * 20 + 0.01);
  });

  it('层数越多越高', () => {
    expect(Math.max(...heightsOf(crossing(900, 2)))).toBeGreaterThan(
      Math.max(...heightsOf(crossing(900, 1))) + 5,
    );
  });

  it('跨过山谷时不随谷底下降', () => {
    const heights = heightsOf(crossing(400), (i) => (i > 1 && i < 19 ? -120 : 0));
    expect(Math.min(...heights)).toBeGreaterThan(-6);
  });

  it('人行桥跨过马路或河流处让出净空，两端是台阶；其余的是贴着水面的栈道', () => {
    const footbridge = crossing(60, 1, { onFoot: true });
    const street = road(0, [
      [25, -50],
      [25, 50],
    ]);
    const heightsOver = (lines: RoadLine[], rivers?: MapLine[]) => {
      const { nodes } = findSpans(lines, LATITUDE, rivers);
      return deckHeights(nodes, new Float64Array(nodes.length));
    };
    expect(Math.max(...heightsOver([...footbridge, street]))).toBeCloseTo(6, 1);
    // 过河的由岸边缓缓升起，短的不会拱成尖顶
    const river = [street.points];
    expect(Math.max(...heightsOver(footbridge, river))).toBeLessThan(0.3 + 0.05 * 31);
    expect(Math.max(...heightsOver(footbridge, river))).toBeGreaterThan(1.1);
    expect(Math.max(...heightsOver(footbridge))).toBeLessThan(1.5);
    // 只在桥头碰到的路不算跨过
    const beside = road(0, [
      [0, 0],
      [0, 80],
    ]);
    expect(Math.max(...heightsOver([...footbridge, beside]))).toBeLessThan(1.5);
  });
});
