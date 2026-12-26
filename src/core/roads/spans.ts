import { metersPerPixel, worldSize } from '../terrain/mercator.ts';
import { markCrossings } from './crossings.ts';
import type { MapLine, RoadLine, Surface } from './road-line.ts';

/** 相距不到这么远的端点视为同一处：瓦片的坐标取整后略有出入，米 */
const SAME_M = 1;
/** 总长不到这么多的桥多是跨过水沟的涵洞，按地面上的路画，米 */
const SHORTEST_M = 20;
/** 每段不长于此，桥面才能平顺地起伏，广角画面中也不会显出折角，米 */
const LONGEST_PIECE_M = 20;

/** 桥上的一处 */
export interface SpanNode {
  /** 墨卡托地图上的位置（0–1） */
  x: number;
  y: number;
  /** 接着地面上的路 */
  grounded: boolean;
  onFoot: boolean;
  /** 人行桥在此跨过什么，须让出净空；traffic 为公路或铁路 */
  over: 'traffic' | 'river' | null;
  /** 架在第几层，相接的几段中最高的 */
  layer: number;
  /** 相邻的节点，以及相距多远，米 */
  links: { to: number; lengthM: number }[];
}

/** 一段桥，依次经过的节点 */
export interface Span {
  nodes: number[];
  halfWidthM: number;
  onFoot: boolean;
  surface: Surface;
}

export interface Spans {
  nodes: SpanNode[];
  spans: Span[];
}

/** 按位置查找，相距 SAME_M 以内的视为同一处；坐标为墨卡托 */
class Places {
  private readonly cells = new Map<string, { x: number; y: number; index: number }[]>();
  constructor(private readonly perM: number) {}

  private cellsAround(x: number, y: number) {
    const [cx, cy] = [x, y].map((value) => Math.floor(value / this.perM / SAME_M));
    return [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => `${cx + dx}/${cy + dy}`));
  }

  find(x: number, y: number) {
    for (const cell of this.cellsAround(x, y))
      for (const known of this.cells.get(cell) ?? [])
        if (Math.hypot(known.x - x, known.y - y) < SAME_M * this.perM) return known.index;
    return null;
  }

  add(x: number, y: number, index: number) {
    const cell = this.cellsAround(x, y)[4];
    this.cells.set(cell, [...(this.cells.get(cell) ?? []), { x, y, index }]);
  }
}

const mercatorPerM = (latitude: number) => 1 / (metersPerPixel(latitude, 0) * worldSize(0));

function lengthOf({ points }: RoadLine, perM: number) {
  let length = 0;
  for (let i = 1; i < points.length; i++)
    length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return length / perM;
}

/** 相接的桥合起来够长的，才当作桥 */
function longBridges(lines: RoadLine[], perM: number) {
  const bridges = lines.filter(({ deckLayer }) => deckLayer > 0);
  const parents = bridges.map((_, i) => i);
  const rootOf = (i: number): number => {
    while (parents[i] !== i) i = parents[i];
    return i;
  };
  const places = new Places(perM);
  bridges.forEach(({ points }, i) => {
    for (const [x, y] of points) {
      const other = places.find(x, y);
      if (other === null) places.add(x, y, i);
      else parents[rootOf(i)] = rootOf(other);
    }
  });
  const totals = new Map<number, number>();
  bridges.forEach((bridge, i) => {
    totals.set(rootOf(i), (totals.get(rootOf(i)) ?? 0) + lengthOf(bridge, perM));
  });
  return new Set(bridges.filter((_, i) => (totals.get(rootOf(i)) ?? 0) >= SHORTEST_M));
}

/** 画在地面上的路，含短得看不出是桥的 */
export function groundLines(lines: RoadLine[], latitude: number) {
  const bridges = longBridges(lines, mercatorPerM(latitude));
  return lines.filter((line) => !bridges.has(line));
}

/** 各座桥在何处相接、在何处落地；rivers 为河流的中线 */
export function findSpans(lines: RoadLine[], latitude: number, rivers: MapLine[] = []): Spans {
  const perM = mercatorPerM(latitude);
  const bridges = longBridges(lines, perM);
  const nodes: SpanNode[] = [];
  const places = new Places(perM);
  const nodeAt = (x: number, y: number, { onFoot, deckLayer }: RoadLine) => {
    const known = places.find(x, y);
    if (known !== null) {
      const node = nodes[known];
      node.layer = Math.max(node.layer, deckLayer);
      node.onFoot &&= onFoot;
      return known;
    }
    const node: SpanNode = {
      x,
      y,
      grounded: false,
      onFoot,
      over: null,
      layer: deckLayer,
      links: [],
    };
    const index = nodes.push(node) - 1;
    places.add(x, y, index);
    return index;
  };
  const spans = [...bridges].map((line): Span => {
    const { points, halfWidthM, onFoot, surface } = line;
    const passed = [nodeAt(...points[0], line)];
    for (let i = 1; i < points.length; i++) {
      const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
      const pieces = Math.ceil(Math.hypot(bx - ax, by - ay) / perM / LONGEST_PIECE_M);
      for (let piece = 1; piece <= pieces; piece++) {
        const t = piece / pieces;
        const [from, to] = [
          passed[passed.length - 1],
          nodeAt(ax + t * (bx - ax), ay + t * (by - ay), line),
        ];
        if (from === to) continue;
        const [a, b] = [nodes[from], nodes[to]];
        const lengthM = Math.hypot(b.x - a.x, b.y - a.y) / perM;
        a.links.push({ to, lengthM });
        b.links.push({ to: from, lengthM });
        passed.push(to);
      }
    }
    return { nodes: passed, halfWidthM, onFoot, surface };
  });
  for (const line of lines)
    if (!bridges.has(line))
      for (const [x, y] of line.points) {
        const met = places.find(x, y);
        if (met !== null) nodes[met].grounded = true;
      }
  markCrossings(nodes, lines, rivers, perM);
  return { nodes, spans: spans.filter((span) => span.nodes.length > 1) };
}
