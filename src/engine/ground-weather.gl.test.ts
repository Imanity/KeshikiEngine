import { WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { wetAlbedo } from '../core/water/wet-surface.ts';
import { FRESH_SNOW } from '../core/weather/ground-history.ts';
import { evaluateGlsl } from './evaluate-glsl.ts';
import {
  createGroundWeather,
  GROUND_WEATHER_DEFINES,
  setGroundWeather,
} from './layers/ground-weather-uniforms.ts';
import groundWeather from './shaders/ground-weather.glsl?raw';

const SIZE = 32;
const defines = Object.entries(GROUND_WEATHER_DEFINES)
  .map(([name, value]) => `#define ${name} ${value}`)
  .join('\n');
const declarations = `precision highp int;\n${defines}\n${groundWeather}
  float place() { return (floor(gl_FragCoord.y) * ${SIZE}.0 + gl_FragCoord.x) / ${SIZE * SIZE}.0; }`;

function evaluate(body: string, weather?: Parameters<typeof setGroundWeather>[1]) {
  const renderer = new WebGLRenderer();
  const uniforms = createGroundWeather();
  if (weather) setGroundWeather(uniforms, weather);
  const values = evaluateGlsl(renderer, SIZE, { declarations, body }, uniforms);
  renderer.dispose();
  return values.map(([value], i) => ({ value, place: (i + 0.5) / SIZE ** 2 }));
}
/** 由海平面以下到最高一项以上 */
const SNOW = 'color = vec4(freshSnowAt(mix(-400.0, 9400.0, place())));';
const elevationOf = (place: number) => -400 + 9800 * place;

it('没有新雪时，任何海拔都不添上雪', () => {
  for (const { value } of evaluate(SNOW)) expect(value).toBe(0);
  for (const { value } of evaluate(SNOW, { freshSnow: null, wetness: 1 })) expect(value).toBe(0);
});

it('新雪随海拔在各项之间线性插值，两端以外不变', () => {
  const highest = FRESH_SNOW.rows - 1;
  const freshSnow = Array.from({ length: FRESH_SNOW.rows }, (_, i) => i / highest);
  for (const { value, place } of evaluate(SNOW, { freshSnow, wetness: 0 })) {
    const row = elevationOf(place) / FRESH_SNOW.stepM;
    expect(value).toBeCloseTo(Math.min(1, Math.max(0, row / highest)), 3);
  }
});

it('潮湿的地面与 TypeScript 一致，全干时丝毫不变', () => {
  const body = 'color = vec4(moistened(vec3(place())), 1.0);';
  const weather = (wetness: number) => ({ freshSnow: null, wetness });
  for (const { value, place } of evaluate(body, weather(1)))
    expect(value).toBeCloseTo(wetAlbedo(place), 4);
  for (const { value, place } of evaluate(body, weather(0))) expect(value).toBe(Math.fround(place));
});
