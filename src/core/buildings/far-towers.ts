import { RAD } from '../math/vec3.ts';
import type { Point } from '../photometry/pollution-atlas.ts';
import { eastNorthOf, groundTrack } from '../terrain/geodesy.ts';
import { groundHeightAt, type LevelHeights } from '../terrain/ground-levels.ts';
import { earthCurve, type Outlook } from '../terrain/skyline.ts';
import { facadeOf, roofColor, seedOf, wallColor } from './appearance.ts';
import { type HighRise, unpackOutline } from './high-rises.ts';
import { areaOf, type MassBuilder } from './massing.ts';
import type { Tower } from './obstacles.ts';
import { wind } from './outline.ts';

/** 四周的建筑只画到数公里，更远处只画高楼：最远到这里，且看上去至少这么高，米与弧度 */
export const FAR_M = 60_000;
const LEAST_ALTITUDE = 0.15 * RAD;
/** 楼脚取四周这么远处的最低点：远处的高程较粗，楼高混入的范围较宽，米 */
const AROUND_M = 100;

const DIRECTIONS = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);

/** 某处四周的最低点，相对机位地面 */
export const lowestAround = (levels: LevelHeights[], center: Point) =>
  Math.min(
    ...DIRECTIONS.map((azimuth) =>
      groundHeightAt(levels, ...groundTrack(center, azimuth)(AROUND_M)),
    ),
  );

/** 加入远处的高楼，返回加入的各栋；isDrawn 排除已经画出的，firstOwner 为首栋的序号 */
export function addFarTowers(
  builder: MassBuilder,
  highRises: HighRise[],
  site: Point & Pick<Outlook, 'refraction'>,
  levels: LevelHeights[],
  isDrawn: (outline: Point[], distanceM: number, tower: Tower) => boolean,
  firstOwner: number,
): Tower[] {
  const toLocal = eastNorthOf(site);
  const towers: Tower[] = [];
  for (const [name, guessed, ...sections] of highRises) {
    const outlines = sections.map(unpackOutline);
    const [corner] = outlines[0];
    const distanceM = Math.hypot(...toLocal(corner));
    const heightM = Math.max(...sections.map(([, topM]) => topM));
    if (distanceM > FAR_M || heightM < distanceM * LEAST_ALTITUDE) continue;
    const tower = { name, heightM, guessed: guessed === 1 };
    if (isDrawn(outlines[0], distanceM, tower)) continue;
    const owner = firstOwner + towers.push(tower) - 1;
    const ground = lowestAround(levels, corner) - distanceM ** 2 * earthCurve(site);
    const seed = seedOf(sections[0].join());
    for (const [i, [bottomM, topM, spireM]] of sections.entries()) {
      const ring = outlines[i].map(toLocal).map(([x, y]) => ({ x, y }));
      const rings = [wind(ring, true)];
      const facade = facadeOf({}, areaOf(rings), bottomM, topM);
      builder.add({
        rings,
        ground,
        bottomM,
        topM,
        roof: { shape: spireM > 0 ? 'pyramidal' : 'flat', heightM: spireM },
        facade,
        wallColor: wallColor({}, facade, seed),
        roofColor: roofColor({}),
        seed,
        owner,
      });
    }
  }
  return towers;
}
