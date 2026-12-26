import type { MapLine, RoadLine } from './road-line.ts';
import type { SpanNode } from './spans.ts';

type Point = MapLine[number];
interface Passage {
  from: Point;
  to: Point;
  layer: number;
  kind: 'traffic' | 'river';
}

/** 分成这么大的方格来查找，米 */
const CELL_M = 50;

/** c 在直线 ab 的哪一侧 */
const side = ([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point) =>
  Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));

/** 两条线段是否交叉；只碰到端点的不算 */
const cross = (a: Point, b: Point, c: Point, d: Point) =>
  side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

/** 线段所到的方格 */
function* cellsOf([ax, ay]: Point, [bx, by]: Point, perM: number) {
  const cell = CELL_M * perM;
  for (let x = Math.floor(Math.min(ax, bx) / cell); x <= Math.max(ax, bx) / cell; x++)
    for (let y = Math.floor(Math.min(ay, by) / cell); y <= Math.max(ay, by) / cell; y++)
      yield `${x}/${y}`;
}

/** 找出人行桥跨过公路、铁路或河流之处，记在两侧的节点上。perM 为一米在墨卡托地图上的长度 */
export function markCrossings(
  nodes: SpanNode[],
  lines: RoadLine[],
  rivers: MapLine[],
  perM: number,
) {
  const passages = new Map<string, Passage[]>();
  const add = (points: MapLine, layer: number, kind: Passage['kind']) => {
    for (let i = 1; i < points.length; i++)
      for (const cell of cellsOf(points[i - 1], points[i], perM)) {
        const passage = { from: points[i - 1], to: points[i], layer, kind };
        const known = passages.get(cell);
        if (known) known.push(passage);
        else passages.set(cell, [passage]);
      }
  };
  for (const { points, onFoot, deckLayer } of lines) if (!onFoot) add(points, deckLayer, 'traffic');
  for (const river of rivers) add(river, 0, 'river');
  nodes.forEach((node, i) => {
    if (!node.onFoot) return;
    const from = [node.x, node.y] as const;
    for (const { to: next } of node.links) {
      if (next < i && nodes[next].onFoot) continue;
      const to = [nodes[next].x, nodes[next].y] as const;
      const crossed = [...cellsOf(from, to, perM)]
        .flatMap((cell) => passages.get(cell) ?? [])
        .filter(
          (passage) => passage.layer < node.layer && cross(from, to, passage.from, passage.to),
        )
        .map(({ kind }) => kind);
      if (crossed.length === 0) continue;
      const over = crossed.includes('traffic') ? 'traffic' : 'river';
      for (const end of [node, nodes[next]]) if (end.over !== 'traffic') end.over = over;
    }
  });
}
