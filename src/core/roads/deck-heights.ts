import type { SpanNode } from './spans.ts';

// 地图中只有桥在第几层，没有桥面的高度，以下按常见的净空与坡度推算

/** 第一层的桥面离下方地面的高度，米：公路上方的净空约 5 m，另计梁高。人行桥的梁较薄 */
const FIRST_DECK_M = 7;
const FOOTBRIDGE_M = 6;
/** 不跨公路、铁路与河流的人行桥多是水边、湿地上的栈道，贴着水面，米 */
const BOARDWALK_M = 1;
/** 此后每一层再高这么多，米 */
const STOREY_M = 6.5;
/** 由落地处升起的坡度：公路一般不超过 5–6%；人行桥的两端是台阶，过河的则多与岸齐平 */
const RAMP_GRADE = 0.05;
const STAIR_GRADE = 0.5;
/** 跨过低处时，桥面顺势下降的坡度 */
const SAG_GRADE = 0.02;
/** 桥面至少高出地面这么多，才不会与地面混在一起，米 */
const LEAST_M = 0.3;
/** 抹去坡度突变处的折角；人行桥两端是台阶，本就有折角 */
const SMOOTHING = 8;

/** 各处取它自身与四周传来的值中最小的；沿桥每走一米，传来的值增加 grade */
function spread(nodes: SpanNode[], values: Float64Array, gradeOf: (node: SpanNode) => number) {
  const waiting = [...values.keys()].filter((i) => values[i] < Number.POSITIVE_INFINITY);
  const queued = new Uint8Array(nodes.length);
  for (const i of waiting) queued[i] = 1;
  for (let head = 0; head < waiting.length; head++) {
    const from = waiting[head];
    queued[from] = 0;
    for (const { to, lengthM } of nodes[from].links) {
      const reached = values[from] + gradeOf(nodes[to]) * lengthM;
      if (reached >= values[to] - 1e-3) continue;
      values[to] = reached;
      if (!queued[to]) {
        queued[to] = 1;
        waiting.push(to);
      }
    }
  }
  return values;
}

const clearanceOf = ({ onFoot, over, layer }: SpanNode) =>
  onFoot && !over ? BOARDWALK_M : (onFoot ? FOOTBRIDGE_M : FIRST_DECK_M) + (layer - 1) * STOREY_M;

/**
 * 各处桥面的高度；grounds 为其下的地面，raised 为大桥主跨上已知的桥面高度。两端由落地处按坡度升起，中间保持净空，
 * 跨过山谷时大致水平，不随谷底下降。
 */
export function deckHeights(
  nodes: SpanNode[],
  grounds: ArrayLike<number>,
  raised: ReadonlyMap<number, number> = new Map(),
) {
  const risingBy = (gradeOf: (node: SpanNode) => number) =>
    spread(
      nodes,
      Float64Array.from(nodes, ({ grounded }, i) =>
        grounded ? grounds[i] + LEAST_M : Number.POSITIVE_INFINITY,
      ),
      gradeOf,
    );
  const ceilings = risingBy(({ onFoot }) => (onFoot ? STAIR_GRADE : RAMP_GRADE));
  const gentle = risingBy(() => RAMP_GRADE);
  const wanted = Float64Array.from(nodes, (node, i) => {
    const highest = node.over === 'river' ? gentle[i] : ceilings[i];
    return -Math.min(raised.get(i) ?? grounds[i] + clearanceOf(node), highest);
  });
  let heights = spread(nodes, wanted, () => SAG_GRADE).map((value, i) =>
    Math.max(grounds[i] + LEAST_M, Math.min(-value, ceilings[i])),
  );
  for (let pass = 0; pass < SMOOTHING; pass++)
    heights = heights.map((height, i) => {
      const { grounded, onFoot, links } = nodes[i];
      if (grounded || onFoot || links.length < 2) return height;
      const around = links.reduce((sum, { to }) => sum + heights[to], 0) / links.length;
      return Math.max(grounds[i] + LEAST_M, 0.5 * (height + around));
    });
  return heights;
}
