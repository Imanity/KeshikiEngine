import { RedFormat, UnsignedByteType } from 'three';
import { ROAD_ZOOMS } from '../../core/roads/road-map.ts';
import { LEVEL_SIZE, LEVELS } from '../../core/terrain/ground-levels.ts';
import { CHANGING_LEVELS } from '../../core/terrain/snow-change.ts';
import { createArrayTexture } from './array-texture.ts';
import { createGroundWeather, GROUND_WEATHER_DEFINES } from './ground-weather-uniforms.ts';
import { createCenters } from './terrain-uniforms.ts';

/** 积雪、水面与道路合为一个纹理，各自由第几层起，见 shaders/snow.glsl 与 lamps.glsl */
export const COVER_LAYERS = {
  snow: 0,
  water: LEVELS,
  roads: 2 * LEVELS,
  fallen: 2 * LEVELS + 4 * ROAD_ZOOMS.length,
};
const COVER_COUNT = COVER_LAYERS.fallen + CHANGING_LEVELS;

/** shaders/snow.glsl 所需的常数 */
export const SNOW_DEFINES = {
  ...GROUND_WEATHER_DEFINES,
  CHANGING_LEVELS,
  FALLEN_LAYER: COVER_LAYERS.fallen.toFixed(1),
};

export const createSnowUniforms = () => ({
  covers: {
    value: createArrayTexture(
      new Uint8Array(COVER_COUNT * LEVEL_SIZE ** 2),
      LEVEL_SIZE,
      COVER_COUNT,
      RedFormat,
      UnsignedByteType,
    ),
  },
  snowCenters: createCenters(),
  snowKnown: { value: false },
  eyeElevation: { value: 0 },
  ...createGroundWeather(),
});
