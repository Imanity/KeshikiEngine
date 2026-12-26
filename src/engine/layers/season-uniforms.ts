import { LEVELS } from '../../core/terrain/ground-levels.ts';
import {
  MOST_CHANGE,
  SEASON_CELL,
  SEASON_LEVEL,
  SEASON_MAPS,
} from '../../core/terrain/season-colors.ts';
import type { Season } from '../../data/season.ts';
import type { Vantage } from '../frame.ts';
import { setLayers } from './array-texture.ts';
import { createCenters, type createTerrainUniforms, setCenters } from './terrain-uniforms.ts';

/** shaders/season.glsl 所需的常数 */
export const SEASON_DEFINES = {
  SEASON_MAPS,
  SEASON_LEVEL,
  MOST_CHANGE: MOST_CHANGE.toFixed(6),
};

export const createSeasonUniforms = () => ({
  seasonCenters: createCenters(SEASON_MAPS),
  seasonKnown: { value: false },
});

/** 颜色放在天空矢量之后的几层 */
export const setSeason = (
  { sky }: Pick<ReturnType<typeof createTerrainUniforms>, 'sky'>,
  season: Season | null,
) => setLayers(sky.value, LEVELS, season?.maps);

/** 换算成地形各级的像素，着色器才能用同一个函数取样 */
export const placeSeason = (
  { seasonCenters }: ReturnType<typeof createSeasonUniforms>,
  { windows }: Season,
  vantage: Vantage,
) =>
  setCenters(
    seasonCenters,
    windows.map(({ zoom, left, top, size }) => ({
      zoom: zoom + Math.log2(SEASON_CELL),
      left: left * SEASON_CELL,
      top: top * SEASON_CELL,
      size: size * SEASON_CELL,
    })),
    vantage,
  );
