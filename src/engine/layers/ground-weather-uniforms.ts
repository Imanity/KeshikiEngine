import { Vector4 } from 'three';
import { WATER_FILM } from '../../core/water/wet-surface.ts';
import { FRESH_SNOW } from '../../core/weather/ground-history.ts';
import type { FrameState } from '../frame.ts';

export const GROUND_WEATHER_DEFINES = {
  FILM_PASSED: WATER_FILM.passed.toExponential(8),
  FILM_TRAPPED: WATER_FILM.trapped.toExponential(8),
  FRESH_ROWS: FRESH_SNOW.rows,
  FRESH_STEP_M: FRESH_SNOW.stepM.toExponential(8),
};

export const createGroundWeather = () => ({
  // Vector4 的末项默认为 1，须写明
  freshSnow: {
    value: Array.from({ length: FRESH_SNOW.rows / 4 }, () => new Vector4(0, 0, 0, 0)),
  },
  wetness: { value: 0 },
});

export function setGroundWeather(
  uniforms: ReturnType<typeof createGroundWeather>,
  { freshSnow, wetness }: Pick<FrameState, 'freshSnow' | 'wetness'>,
) {
  uniforms.wetness.value = wetness;
  uniforms.freshSnow.value.forEach((rows, i) => {
    if (freshSnow) rows.fromArray(freshSnow, i * 4);
    else rows.set(0, 0, 0, 0);
  });
}
