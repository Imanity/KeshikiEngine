import { BODY_IDS } from '../../core/astro/ephemeris.ts';
import { BODIES, type SkyObject } from '../../core/astro/sky-object.ts';
import type { FrameState } from '../frame.ts';
import { limitingMagnitude } from './annotation.ts';
import type { CatalogIndex } from './catalog-index.ts';
import { DEEP_SKY_LIMIT, STAR_LIMIT } from './catalog-labels.ts';
import type { Point, SkyProjector } from './sky-projector.ts';

/** 点击处与天体的最大距离，兼顾手指，像素 */
const TOLERANCE = 16;
/** 比标注更暗的天体也能点中，但暗到画面上看不见的不能，星等 */
const BEYOND_LABELS = 3;
/** 相距多少像素抵得上 1 等的亮度差 */
const PIXELS_PER_MAGNITUDE = 5;

interface Candidate {
  object: SkyObject;
  at: Point;
  rank: number;
  /** 可点击的半径，像素 */
  reach: number;
}

/**
 * 圈住点击处的天体中取最小的，因此大星系前方的恒星或伴星系也能选中；
 * 同样大小时取又亮又近的。
 */
export function pickObject(
  [x, y]: Point,
  sky: SkyProjector,
  frame: FrameState,
  catalog: { stars: CatalogIndex; deepSky: CatalogIndex },
): SkyObject | null {
  const reach = (angularRadius: number) => Math.max(TOLERANCE, angularRadius / sky.pixelAngle);
  const listed = (index: CatalogIndex, atReference: number) =>
    index
      .visible(sky, frame, limitingMagnitude(atReference + BEYOND_LABELS, sky))
      .map((found): Candidate => ({ ...found, reach: reach((found.object.size ?? 0) / 2) }));
  const bodies = BODY_IDS.flatMap((id): Candidate[] => {
    const { apparent, angularRadius, magnitude } = frame.bodies[id];
    const at = !sky.isHidden(apparent) && sky.place(apparent);
    return at ? [{ object: BODIES[id], at, rank: magnitude, reach: reach(angularRadius) }] : [];
  });
  const comets = frame.comets.flatMap(({ comet, direction, magnitude }): Candidate[] => {
    const { apparent, hidden } = sky.look(direction);
    const at = !hidden && sky.place(apparent);
    const bright = magnitude < limitingMagnitude(DEEP_SKY_LIMIT + BEYOND_LABELS, sky);
    return at && bright ? [{ object: comet, at, rank: magnitude, reach: TOLERANCE }] : [];
  });
  const stations = frame.stations.flatMap(
    ({ station, celestial, magnitude, light }): Candidate[] => {
      const { apparent, hidden } = sky.look(celestial);
      const at = light > 0 && !hidden && sky.place(apparent);
      return at ? [{ object: station, at, rank: magnitude, reach: TOLERANCE }] : [];
    },
  );

  const [best] = [
    ...bodies,
    ...comets,
    ...stations,
    ...listed(catalog.stars, STAR_LIMIT),
    ...listed(catalog.deepSky, DEEP_SKY_LIMIT),
  ]
    .map((candidate) => {
      const distance = Math.hypot(candidate.at[0] - x, candidate.at[1] - y);
      return { ...candidate, distance, score: candidate.rank + distance / PIXELS_PER_MAGNITUDE };
    })
    .filter(({ distance, reach }) => distance <= reach)
    .sort((a, b) => a.reach - b.reach || a.score - b.score);
  return best?.object ?? null;
}
