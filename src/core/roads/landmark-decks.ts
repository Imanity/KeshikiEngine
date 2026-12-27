import type { LandmarkDeck } from '../buildings/landmark.ts';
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

/** 地标桥面中央的双臂路灯；灯杆已在模型里 */
export function lampsOnLandmark({ line, lamps }: LandmarkDeck): Lamp[] {
  if (!lamps) return [];
  const { firstM, everyM, heightM, armM, darkM: [from, to] = [0, 0] } = lamps;
  const lit: Lamp[] = [];
  let [untilNext, passedM] = [firstM, 0];
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay, az], [bx, by, bz]] = [line[i - 1], line[i]];
    const [dx, dy] = [bx - ax, by - ay];
    const lengthM = Math.hypot(dx, dy);
    for (; untilNext < lengthM; untilNext += everyM) {
      const alongM = passedM + untilNext;
      if (alongM > from && alongM < to) continue;
      const t = untilNext / lengthM;
      const pole: [number, number] = [ax + t * dx, ay + t * dy];
      for (const side of [-1, 1])
        lit.push({
          ...DECK_LAMP,
          x: pole[0] + (side * armM * dy) / lengthM,
          y: pole[1] - (side * armM * dx) / lengthM,
          z: az + t * (bz - az) + heightM,
          heightM,
          pole,
        });
    }
    untilNext -= lengthM;
    passedM += lengthM;
  }
  return lit;
}
