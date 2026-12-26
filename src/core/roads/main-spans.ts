import type { BridgeTower } from './bridge-towers.ts';
import type { SpanNode, Spans } from './spans.ts';

/** 桥塔的中心离桥面中线不超过此值，米；双向分开的桥，塔在两幅桥面之间 */
const BESIDE_M = 35;
/** 主跨的长度，米；最长的 1915 恰纳卡莱大桥为 2023 m */
const SHORTEST_MAIN_M = 80;
export const LONGEST_MAIN_M = 2_100;
/** 主跨大致是直的 */
const STRAIGHT = 1.1;

// 以下由塔高与跨度推算桥面的高度。悬索桥的垂跨比约 1/9–1/11，缆索的最低处离桥面约 3 m；
// 斜拉桥的塔在桥面以上的部分约为主跨的 0.2–0.25。Gimsing 与 Georgakis 2012, Cable Supported Bridges
const SAG_RATIO = 0.1;
const CABLE_ABOVE_DECK_M = 3;
const STAYED_RATIO = 0.235;
/** 塔高也不知道时，桥面随跨度增高，但通航净空一般不超过 65 m */
const DECK_BY_LENGTH = 0.06;
const DECK_RANGE_M = [10, 90] as const;
const MOST_ASSUMED_M = 65;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** 桥塔的腿立在桥面两侧，离桥边这么远，米 */
const BESIDE_DECK_M = 1.5;

/** 相对机位的地面，米。halfWidthM 为 0 时不清楚 */
export interface LocalTower extends Pick<BridgeTower, 'heightM' | 'halfWidthM' | 'kind'> {
  x: number;
  y: number;
  ground: number;
}

/** 桥面旁的桥塔。halfWidthM 为 0 时只有一条腿，立在桥的中线上 */
export interface StandingTower extends LocalTower {
  /** 桥面的边缘离塔的中心，米 */
  deckHalfM: number;
}

/** 两座桥塔之间的一跨 */
export interface MainSpan {
  from: StandingTower;
  to: StandingTower;
  lengthM: number;
  suspended: boolean;
  /** 桥面离水面或地面的高度，以及塔顶高出桥面多少，米 */
  deckM: number;
  riseM: number;
  /** 其间的桥面，每幅依次经过的节点 */
  paths: number[][];
}

/** 由跨度与塔高推算；塔高为 0 时表示不知道 */
export function proportionsOf(lengthM: number, heightM: number, kind: BridgeTower['kind']) {
  const [lowest, highest] = DECK_RANGE_M;
  const suspensionRise = SAG_RATIO * lengthM + CABLE_ABOVE_DECK_M;
  const stayedRise = STAYED_RATIO * lengthM;
  // 地图上有的悬索桥标成了斜拉桥：塔不够高，撑不起这么长的斜拉索
  const tooLow = heightM > 0 && heightM < stayedRise;
  const suspended = kind === 'suspension' || tooLow || (kind === null && lengthM > 700);
  const riseM = suspended ? suspensionRise : stayedRise;
  if (heightM === 0) {
    const deckM = clamp(DECK_BY_LENGTH * lengthM, lowest, MOST_ASSUMED_M);
    return { suspended, deckM, riseM };
  }
  const deckM = clamp(heightM - riseM, Math.min(lowest, heightM / 2), highest);
  return { suspended, deckM, riseM: heightM - deckM };
}

/** 沿桥由 from 走到 goals 之一的最短路线；超过 longestM 时为 null */
function pathBetween(nodes: SpanNode[], from: number, goals: Set<number>, longestM: number) {
  const reached = new Map([[from, { lengthM: 0, before: -1 }]]);
  const waiting = [from];
  let best: { at: number; lengthM: number } | null = null;
  for (let head = 0; head < waiting.length; head++) {
    const at = waiting[head];
    const { lengthM } = reached.get(at) as { lengthM: number };
    if (goals.has(at) && lengthM < (best?.lengthM ?? longestM)) best = { at, lengthM };
    for (const link of nodes[at].links) {
      const total = lengthM + link.lengthM;
      if (total > longestM || total >= (reached.get(link.to)?.lengthM ?? Number.POSITIVE_INFINITY))
        continue;
      reached.set(link.to, { lengthM: total, before: at });
      waiting.push(link.to);
    }
  }
  if (!best) return null;
  const path = [best.at];
  for (let at = best.at; at !== from; path.push(at)) at = reached.get(at)?.before ?? from;
  return path.reverse();
}

/** 地图上多半没有画出塔有几条腿：轮廓比桥面窄得多，或是斜拉桥而不清楚时，当作一条 */
const isSingle = ({ halfWidthM, kind }: LocalTower, deckHalfM: number) =>
  halfWidthM > 0 ? halfWidthM < 0.6 * deckHalfM : kind === 'stayed';

/** 找出由桥塔撑起的各跨；positions 为各节点相对机位的位置 */
export function findMainSpans(
  { nodes, spans }: Spans,
  positions: readonly { x: number; y: number }[],
  marked: LocalTower[],
): MainSpan[] {
  const decks = spans.filter(({ onFoot }) => !onFoot);
  /** 桥塔旁的各幅桥面上最近的一处 */
  const besideOf = (tower: LocalTower) =>
    decks.flatMap(({ nodes: passed, halfWidthM }) => {
      const distances = passed.map((i) =>
        Math.hypot(positions[i].x - tower.x, positions[i].y - tower.y),
      );
      const distanceM = Math.min(...distances);
      if (distanceM > BESIDE_M) return [];
      return [{ node: passed[distances.indexOf(distanceM)], edgeM: distanceM + halfWidthM }];
    });
  const beside: number[][] = [];
  const towers = marked.flatMap((tower): StandingTower[] => {
    const near = besideOf(tower);
    if (near.length === 0) return [];
    beside.push(near.map(({ node }) => node));
    const deckHalfM = Math.max(...near.map(({ edgeM }) => edgeM));
    const halfWidthM = isSingle(tower, deckHalfM) ? 0 : deckHalfM + BESIDE_DECK_M;
    return [{ ...tower, deckHalfM, halfWidthM }];
  });
  const distance = (a: LocalTower, b: LocalTower) => Math.hypot(a.x - b.x, a.y - b.y);
  return towers.flatMap((from, i) =>
    towers.slice(i + 1).flatMap((to, j): MainSpan[] => {
      const lengthM = distance(from, to);
      if (lengthM < SHORTEST_MAIN_M || lengthM > LONGEST_MAIN_M) return [];
      const isBetween = (other: LocalTower) =>
        other !== from &&
        other !== to &&
        distance(from, other) + distance(other, to) < 1.05 * lengthM;
      if (towers.some(isBetween)) return [];
      const goals = new Set(beside[i + 1 + j]);
      const paths = beside[i].flatMap((start) => {
        const path = pathBetween(nodes, start, goals, STRAIGHT * lengthM);
        return path && path.length > 1 ? [path] : [];
      });
      if (paths.length === 0) return [];
      const heightM = Math.max(from.heightM, to.heightM);
      const kind = from.kind ?? to.kind;
      return [{ from, to, lengthM, paths, ...proportionsOf(lengthM, heightM, kind) }];
    }),
  );
}

/** 主跨上各节点的桥面高度，中间略微拱起 */
export function raisedDecks(mainSpans: MainSpan[]) {
  const raised = new Map<number, number>();
  for (const { from, to, deckM, lengthM, paths } of mainSpans)
    for (const path of paths)
      path.forEach((node, i) => {
        const t = i / (path.length - 1);
        const camber = 0.02 * lengthM * t * (1 - t);
        const height = from.ground + t * (to.ground - from.ground) + deckM + camber;
        raised.set(node, Math.max(raised.get(node) ?? Number.NEGATIVE_INFINITY, height));
      });
  return raised;
}
