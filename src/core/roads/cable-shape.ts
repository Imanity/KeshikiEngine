import type { Vec3 } from '../math/vec3.ts';
import { type Emit, quad } from './bridge-shape.ts';
import type { MainSpan, StandingTower } from './main-spans.ts';

/** 桥塔与缆索的反照率：浅灰的涂装或混凝土，示意 */
const PALE: Vec3 = [0.5, 0.5, 0.49];
/** 粗细，米：主缆、吊索、斜拉索 */
const MAIN_CABLE_M = 0.8;
const HANGER_M = 0.12;
const STAY_M = 0.2;
/** 远看时缆索不到一个像素，画得至少有这么宽，才不会断断续续；弧度 */
const THINNEST = 0.0006;
/** 主缆上的灯相隔多远，米：明石海峡大桥两根主缆合计约 8 km，装有 1084 组 */
const CABLE_LAMP_EVERY_M = 7.5;
/** 吊索与斜拉索的间距，米 */
const HANGER_EVERY_M = 18;
const STAY_EVERY_M = 22;
/** 边跨与主跨之比 */
const SIDE_SHARE = 0.38;
/** 塔腿与横梁的尺寸，占塔高的比例 */
const LEG = { across: 0.028, along: 0.045 };
const BEAM = 0.035;
const LEAST_LEG_M = 2.5;

const mix = (a: number, b: number, t: number) => a + t * (b - a);

/** 一根细索，由互相垂直的两片组成，从哪边看都有宽度 */
function addCable(emit: Emit, a: Vec3, b: Vec3, thicknessM: number) {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const level = Math.max(1e-6, Math.hypot(dx, dy));
  const length = Math.max(1e-6, Math.hypot(level, dz));
  const upright = level < 1e-3;
  const side: Vec3 = upright ? [1, 0, 0] : [dy / level, -dx / level, 0];
  const up: Vec3 = upright
    ? [0, 1, 0]
    : [(-dx * dz) / (level * length), (-dy * dz) / (level * length), level / length];
  const widthAt = ([x, y]: Vec3) => Math.max(thicknessM, THINNEST * Math.hypot(x, y)) / 2;
  const shifted = (at: Vec3, along: Vec3, by: number): Vec3 => [
    at[0] + by * along[0],
    at[1] + by * along[1],
    at[2] + by * along[2],
  ];
  for (const [across, facing] of [
    [side, up],
    [up, side],
  ] as const)
    quad(
      emit,
      [
        shifted(a, across, -widthAt(a)),
        shifted(b, across, -widthAt(b)),
        shifted(b, across, widthAt(b)),
        shifted(a, across, widthAt(a)),
      ],
      facing,
      PALE,
    );
}

/** 竖直的方柱或横梁：以 center 为中心，沿桥与横桥方向各伸出一半 */
function addBox(
  emit: Emit,
  center: readonly [number, number],
  along: readonly [number, number],
  halfAcrossM: number,
  halfAlongM: number,
  bottom: number,
  top: number,
) {
  const across = [along[1], -along[0]] as const;
  const corner = (i: number, j: number, z: number): Vec3 => [
    center[0] + i * halfAcrossM * across[0] + j * halfAlongM * along[0],
    center[1] + i * halfAcrossM * across[1] + j * halfAlongM * along[1],
    z,
  ];
  const around = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const;
  const outward = [[-along[0], -along[1]], across, along, [-across[0], -across[1]]];
  around.forEach(([i, j], side) => {
    const [k, l] = around[(side + 1) % 4];
    quad(
      emit,
      [corner(i, j, bottom), corner(k, l, bottom), corner(k, l, top), corner(i, j, top)],
      [outward[side][0], outward[side][1], 0],
      PALE,
      'floodlit',
    );
  });
  for (const [z, up] of [
    [bottom, -1],
    [top, 1],
  ]) {
    const [a, b, c, d] = around.map(([i, j]) => corner(i, j, z));
    quad(emit, [a, b, c, d], [0, 0, up], PALE, 'floodlit');
  }
}

/** 塔底往水下多伸一截，米 */
const BURIED_M = 6;

function addTower(
  emit: Emit,
  { x, y, ground, halfWidthM }: StandingTower,
  along: readonly [number, number],
  topM: number,
  deckM: number,
) {
  const across = [along[1], -along[0]] as const;
  const halfAcross = Math.max(LEAST_LEG_M, LEG.across * topM) / 2;
  const halfAlong = Math.max(LEAST_LEG_M, LEG.along * topM) / 2;
  const bottom = ground - BURIED_M;
  if (halfWidthM === 0) {
    addBox(emit, [x, y], along, halfAcross, halfAlong, bottom, ground + topM);
    return;
  }
  for (const side of [-1, 1])
    addBox(
      emit,
      [x + side * halfWidthM * across[0], y + side * halfWidthM * across[1]],
      along,
      halfAcross,
      halfAlong,
      bottom,
      ground + topM,
    );
  const depth = BEAM * topM;
  for (const under of [topM, (topM + deckM) / 2, deckM - 3]) {
    const top = ground + under;
    addBox(emit, [x, y], along, halfWidthM, 0.7 * halfAlong, top - depth, top);
  }
}

/** 某处桥面的高度；四周没有桥时为 null */
export type DeckAt = (x: number, y: number) => number | null;

/** 大桥上的灯装在哪里：主缆沿线，与塔顶（离桥下的地面多高） */
export interface BridgeLights {
  onCable(at: Vec3): void;
  onTower(at: Vec3, heightM: number): void;
}

/** 一跨的缆索；deckAt 供边跨找到桥面。tops 为两端塔顶的高度 */
function addCables(
  emit: Emit,
  { from, to, lengthM, suspended }: MainSpan,
  tops: number[],
  deckAt: DeckAt,
  lights: BridgeLights,
) {
  const along = [(to.x - from.x) / lengthM, (to.y - from.y) / lengthM] as const;
  const across = [along[1], -along[0]] as const;
  /** 沿桥走 s 米、离中线 w 米处；s 自 from 算起，可以为负 */
  const at = (s: number, w: number, z: number): Vec3 => [
    from.x + s * along[0] + w * across[0],
    from.y + s * along[1] + w * across[1],
    z,
  ];
  const deck = (s: number) => deckAt(from.x + s * along[0], from.y + s * along[1]);
  const ends = [
    { tower: from, s: 0, outward: -1, top: tops[0] },
    { tower: to, s: lengthM, outward: 1, top: tops[1] },
  ];
  for (const side of [-1, 1]) {
    const widths = ends.map(({ tower: { halfWidthM, deckHalfM } }) => ({
      top: side * halfWidthM,
      deck: side * (halfWidthM || deckHalfM),
    }));
    if (suspended) {
      const lowest = (deck(lengthM / 2) ?? Math.min(...tops) - 0.1 * lengthM) + 3;
      const sag = (tops[0] + tops[1]) / 2 - lowest;
      const cableAt = (t: number): Vec3 =>
        at(
          t * lengthM,
          mix(widths[0].top, widths[1].top, t),
          mix(tops[0], tops[1], t) - 4 * sag * t * (1 - t),
        );
      const count = Math.max(8, Math.round(lengthM / HANGER_EVERY_M));
      for (let i = 0; i < count; i++) {
        addCable(emit, cableAt(i / count), cableAt((i + 1) / count), MAIN_CABLE_M);
        const [x, y, z] = cableAt((i + 0.5) / count);
        const below = deck(((i + 0.5) / count) * lengthM);
        if (below !== null && z - below > 1) addCable(emit, [x, y, z], [x, y, below], HANGER_M);
      }
      const lamps = Math.round(lengthM / CABLE_LAMP_EVERY_M);
      for (let i = 0; i < lamps; i++) lights.onCable(cableAt((i + 0.5) / lamps));
    }
    ends.forEach(({ s, outward, top }, end) => {
      const width = widths[end];
      /** 往塔的一侧走 distance 米处的桥面；没有桥了为 null */
      const reach = (direction: number, distance: number) => {
        const z = deck(s + direction * distance);
        return z === null ? null : at(s + direction * distance, width.deck, z);
      };
      if (suspended) {
        // 边跨的主缆落到桥面处为止；桥在那之前已经落地时，就近锚固
        for (let distance = SIDE_SHARE * lengthM; distance > 30; distance -= 20) {
          const anchor = reach(outward, distance);
          if (!anchor) continue;
          const start = at(s, width.top, top);
          addCable(emit, start, anchor, MAIN_CABLE_M);
          const lamps = Math.round(distance / CABLE_LAMP_EVERY_M);
          for (let i = 0; i < lamps; i++) {
            const t = (i + 0.5) / lamps;
            lights.onCable(start.map((value, axis) => mix(value, anchor[axis], t)) as Vec3);
          }
          break;
        }
        return;
      }
      const base = deck(s) ?? top / 2;
      const count = Math.max(4, Math.min(16, Math.round((0.48 * lengthM) / STAY_EVERY_M)));
      for (const direction of [-outward, outward]) {
        const farthest = direction === outward ? 0.42 * lengthM : 0.48 * lengthM;
        for (let i = 1; i <= count; i++) {
          const anchor = reach(direction, (farthest * i) / count);
          if (!anchor) break;
          const z = mix(base, top, 0.5 + (0.45 * i) / count);
          addCable(emit, at(s, width.top, z), anchor, STAY_M);
        }
      }
    });
  }
}

/** 各跨的桥塔与缆索；地图上已画出的桥塔不再重复 */
export function addCableBridges(
  emit: Emit,
  mainSpans: MainSpan[],
  deckAt: DeckAt,
  isBuilt: (tower: StandingTower, topM: number) => boolean,
  lights: BridgeLights,
) {
  const towers = new Map<StandingTower, { topM: number; deckM: number; along: [number, number] }>();
  for (const { from, to, lengthM, deckM, riseM } of mainSpans)
    for (const tower of [from, to]) {
      let topM = tower.heightM || deckM + riseM;
      // 米约高架桥这样立在高墩上的，标注的塔高从桥面算起
      const deckAbove = (deckAt(tower.x, tower.y) ?? tower.ground) - tower.ground;
      if (deckAbove > topM - 10) topM += deckAbove;
      if (topM <= (towers.get(tower)?.topM ?? 0)) continue;
      const along: [number, number] = [(to.x - from.x) / lengthM, (to.y - from.y) / lengthM];
      towers.set(tower, { topM, deckM, along });
    }
  for (const [tower, { topM, deckM, along }] of towers) {
    if (!isBuilt(tower, topM)) addTower(emit, tower, along, topM, deckM);
    const { x, y, ground, halfWidthM } = tower;
    for (const side of halfWidthM > 0 ? [-1, 1] : [0]) {
      const offsetM = side * halfWidthM;
      lights.onTower([x + offsetM * along[1], y - offsetM * along[0], ground + topM], topM);
    }
  }
  for (const span of mainSpans) {
    const tops = [span.from, span.to].map((tower) => tower.ground + (towers.get(tower)?.topM ?? 0));
    addCables(emit, span, tops, deckAt, lights);
  }
}
