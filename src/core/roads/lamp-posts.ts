import type { Vec3 } from '../math/vec3.ts';
import { type DeckPoint, type Emit, quad } from './bridge-shape.ts';
import { DECK_LAMP, type Lamp } from './street-lamps.ts';

/** 离机位超过此距离的灯杆细得看不见，不画，米；画面随人走动，走出 300 m 才重新载入 */
export const POSTS_WITHIN_M = 400;
/** 灯杆与灯具的粗细，米；反照率约为镀锌钢 */
const POLE_M = 0.14;
const HEAD_M = { along: 0.5, across: 0.22, thick: 0.1 };
const STEEL: Vec3 = [0.3, 0.3, 0.3];

type Flat = readonly [x: number, y: number];

/** 沿 along 伸展的水平长方体 */
function addBeam(emit: Emit, [x, y, z]: Vec3, along: Flat, halves: Vec3) {
  const across: Flat = [along[1], -along[0]];
  const corner = (i: number, j: number, k: number): Vec3 => [
    x + i * halves[0] * along[0] + j * halves[1] * across[0],
    y + i * halves[0] * along[1] + j * halves[1] * across[1],
    z + k * halves[2],
  ];
  for (const sign of [-1, 1]) {
    quad(
      emit,
      [corner(-1, sign, -1), corner(1, sign, -1), corner(1, sign, 1), corner(-1, sign, 1)],
      [sign * across[0], sign * across[1], 0],
      STEEL,
    );
    quad(
      emit,
      [corner(-1, -1, sign), corner(1, -1, sign), corner(1, 1, sign), corner(-1, 1, sign)],
      [0, 0, sign],
      STEEL,
    );
  }
}

/** 一根灯杆，与由它伸到路面上方的灯具 */
export function addPost(emit: Emit, { x, y, z: top, heightM, pole }: Lamp) {
  const ground = top - heightM;
  const reachM = Math.max(1e-3, Math.hypot(x - pole[0], y - pole[1]));
  const along: Flat = [(x - pole[0]) / reachM, (y - pole[1]) / reachM];
  const corners = [0, 1, 2].map((i): Flat => {
    const angle = (2 * Math.PI * i) / 3;
    return [Math.cos(angle), Math.sin(angle)];
  });
  corners.forEach((from, i) => {
    const to = corners[(i + 1) % 3];
    const at = ([cx, cy]: Flat, z: number): Vec3 => [
      pole[0] + (cx * POLE_M) / 2,
      pole[1] + (cy * POLE_M) / 2,
      z,
    ];
    quad(
      emit,
      // 埋进地里一点，坡上也不悬空
      [at(from, ground - 0.5), at(to, ground - 0.5), at(to, top), at(from, top)],
      [from[0] + to[0], from[1] + to[1], 0],
      STEEL,
    );
  });
  const middle: Vec3 = [(x + pole[0]) / 2, (y + pole[1]) / 2, top];
  addBeam(emit, middle, along, [reachM / 2, 0.04, 0.04]);
  addBeam(emit, [x, y, top], along, [HEAD_M.along / 2, HEAD_M.across / 2, HEAD_M.thick / 2]);
}

/** 桥面两侧交错的路灯 */
export function lampsOnDeck(points: DeckPoint[], halfWidthM: number) {
  const { heightM, everyM, candela, tone } = DECK_LAMP;
  const lamps: Lamp[] = [];
  let untilNext = everyM / 2;
  for (let i = 1; i < points.length; i++) {
    const [from, to] = [points[i - 1], points[i]];
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const lengthM = Math.max(1e-6, Math.hypot(dx, dy));
    for (; untilNext < lengthM; untilNext += everyM) {
      const t = untilNext / lengthM;
      const side = lamps.length % 2 === 0 ? 1 : -1;
      const aside = (offsetM: number): [number, number] => [
        from.x + t * dx + (side * offsetM * dy) / lengthM,
        from.y + t * dy - (side * offsetM * dx) / lengthM,
      ];
      const [x, y] = aside(halfWidthM - 1.5);
      const z = from.z + t * (to.z - from.z) + heightM;
      lamps.push({ x, y, z, heightM, candela, tone, pole: aside(halfWidthM) });
    }
    untilNext -= lengthM;
  }
  return lamps;
}
