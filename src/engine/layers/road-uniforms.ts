import { ROAD_ZOOMS } from '../../core/roads/road-map.ts';
import { MOST_STREET_LUX } from '../../core/roads/street-lamps.ts';
import { NEAREST_ZOOM } from '../../core/terrain/ground-levels.ts';
import { createCenters } from './terrain-uniforms.ts';

/** shaders/lamps.glsl 所需的常数 */
export const ROAD_DEFINES = {
  ROAD_LEVELS: ROAD_ZOOMS.length,
  /** 最近一级比地形最近的一级细多少倍 */
  ROAD_SCALE: (2 ** (ROAD_ZOOMS[0] - NEAREST_ZOOM)).toFixed(1),
  MOST_STREET_LUX: MOST_STREET_LUX.toFixed(1),
};

export const createRoadUniforms = () => ({
  roadCenters: createCenters(ROAD_ZOOMS.length),
  roadSpacing: { value: 1 },
  roadsKnown: { value: false },
});
