import type { Vec3 } from '../core/math/vec3.ts';
import { eastNorthOf } from '../core/terrain/geodesy.ts';
import type { Buildings } from '../data/buildings.ts';
import type { FrameState, Vantage } from './frame.ts';

/** 建筑坐标的原点相对眼睛的位移：东、北、上，米 */
export function shiftFrom(
  vantage: Vantage,
  { levels }: Pick<NonNullable<FrameState['ground']>, 'levels'>,
  { site }: Pick<Buildings, 'site'>,
): Vec3 {
  const up = site.elevationM - levels[0].groundElevationM - vantage.eyeLevelM;
  return [...eastNorthOf(vantage)(site), up];
}
