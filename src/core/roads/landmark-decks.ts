import type { EvenLamps, LandmarkDeck } from '../buildings/landmark.ts';
import type { Vec3 } from '../math/vec3.ts';
import type { Spans } from './spans.ts';
import { DECK_LAMP, type Lamp } from './street-lamps.ts';

interface Place {
  x: number;
  y: number;
}

/** 离折线最近处多远，以及那里的高度 */
function nearestOn(line: Vec3[], { x, y }: Place) {
  let nearest = { distanceM: Number.POSITIVE_INFINITY, z: 0 };
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay, az], [bx, by, bz]] = [line[i - 1], line[i]];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const distanceM = Math.hypot(x - ax - t * dx, y - ay - t * dy);
    if (distanceM < nearest.distanceM) nearest = { distanceM, z: az + t * (bz - az) };
  }
  return nearest;
}

/**
 * 地图上由地标代替的桥，各节点的桥面高度。
 * 大半落在地标桥面上的才算：从桥下穿过的，只有几个节点在它旁边
 */
export function carriedNodes({ spans }: Spans, places: Place[], decks: LandmarkDeck[]) {
  const carried = new Map<number, number>();
  for (const { line, besideM } of decks)
    for (const { nodes } of spans) {
      const within = nodes.flatMap((node) => {
        const { distanceM, z } = nearestOn(line, places[node]);
        return distanceM < besideM ? [[node, z] as const] : [];
      });
      if (within.length > nodes.length / 2) for (const [node, z] of within) carried.set(node, z);
    }
  return carried;
}

/** 依次经过的节点中，不由地标代替的各段；与地标相接的一端也在内，两边才不会断开 */
export function uncarried(nodes: number[], carried: ReadonlyMap<number, number>) {
  const pieces: number[][] = [];
  for (let i = 1; i < nodes.length; i++) {
    if (carried.has(nodes[i - 1]) && carried.has(nodes[i])) continue;
    const last = pieces.at(-1);
    if (last?.at(-1) === nodes[i - 1]) last.push(nodes[i]);
    else pieces.push([nodes[i - 1], nodes[i]]);
  }
  return pieces;
}

/** 等距的灯杆沿中线的里程 */
function evenly({ firstM, everyM, darkM: [from, to] = [0, 0] }: EvenLamps, lengthM: number) {
  const count = Math.ceil((lengthM - firstM) / everyM);
  const marks = Array.from({ length: count }, (_, i) => firstM + i * everyM);
  return marks.filter((mark) => mark <= from || mark >= to);
}

/** 地标桥面两侧成对的路灯；灯杆已在模型里 */
export function lampsOnLandmark({ line, lamps }: LandmarkDeck): Lamp[] {
  if (!lamps) return [];
  const { heightM, armM } = lamps;
  const lengths = line.slice(1).map(([x, y], i) => Math.hypot(x - line[i][0], y - line[i][1]));
  const wholeM = lengths.reduce((sum, length) => sum + length, 0);
  const marks = 'atM' in lamps ? lamps.atM : evenly(lamps, wholeM);
  return marks.flatMap((mark) => {
    let [i, untilM] = [0, mark];
    while (i < lengths.length - 1 && untilM >= lengths[i]) untilM -= lengths[i++];
    const [[ax, ay, az], [bx, by, bz]] = [line[i], line[i + 1]];
    const t = untilM / lengths[i];
    const pole: [number, number] = [ax + t * (bx - ax), ay + t * (by - ay)];
    const arm = armM / lengths[i];
    return [-1, 1].map((side) => ({
      ...DECK_LAMP,
      x: pole[0] + side * arm * (by - ay),
      y: pole[1] - side * arm * (bx - ax),
      z: az + t * (bz - az) + heightM,
      heightM,
      pole,
    }));
  });
}
