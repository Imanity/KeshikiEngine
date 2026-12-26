import { WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { RAD, type Vec3 } from '../core/math/vec3.ts';
import { MOST_CHANGE, SEASON_SIZE, seasonWindows } from '../core/terrain/season-colors.ts';
import { evaluateGlsl } from './evaluate-glsl.ts';
import {
  createSeasonUniforms,
  placeSeason,
  SEASON_DEFINES,
  setSeason,
} from './layers/season-uniforms.ts';
import {
  createTerrainUniforms,
  disposeTerrain,
  TERRAIN_DEFINES,
} from './layers/terrain-uniforms.ts';
import seasonal from './shaders/season.glsl?raw';
import terrain from './shaders/terrain.glsl?raw';

const vantage = { latitude: 36 * RAD, longitude: 138 * RAD, eyeLevelM: 2 };
const windows = seasonWindows(vantage.latitude, vantage.longitude);
const defines = Object.entries({ ...TERRAIN_DEFINES, ...SEASON_DEFINES, PI: Math.PI })
  .map(([name, value]) => `#define ${name} ${value}`)
  .join('\n');
const declarations = `precision highp int;\nprecision highp sampler2DArray;\n${defines}\n${terrain}\n${seasonal}`;

/** 近处一幅东半边红色加倍，远处一幅处处绿色减半；四周像树林一样绿 */
const FOREST = 128 + Math.round(127 * 0.5);
const code = (ratio: number) => 128 + Math.round((127 * Math.log(ratio)) / MOST_CHANGE);
const paint = (colorAt: (column: number) => number[]) =>
  Uint8Array.from({ length: 4 * SEASON_SIZE ** 2 }, (_, i) => {
    return colorAt(Math.floor(i / 4) % SEASON_SIZE)[i % 4];
  });
const maps = [
  paint((column) => [column >= SEASON_SIZE / 2 ? code(2) : 128, 128, 128, FOREST]),
  paint(() => [128, code(0.5), 128, FOREST]),
];

/** 东方 eastM 米处，影像的颜色改成了多少倍 */
function changeAt(eastM: number, albedo: Vec3, known = true) {
  const renderer = new WebGLRenderer();
  const uniforms = { ...createTerrainUniforms(), ...createSeasonUniforms() };
  const season = { maps, windows, daysMs: [] };
  setSeason(uniforms, season);
  placeSeason(uniforms, season, vantage);
  uniforms.seasonKnown.value = known;
  uniforms.latitude.value.set(Math.sin(vantage.latitude), Math.cos(vantage.latitude));
  uniforms.curvature.value.set(6.38e6, 6.36e6);
  uniforms.levelSpacing.value = 15;
  const color = `vec3(${albedo.map((value) => value.toFixed(4)).join(', ')})`;
  const body = `vec2 offset = vec2(${eastM.toFixed(1)}, 0.0);
    color = vec4(inSeason(${color}, seasonChange(mercatorOffset(offset), length(offset))), 1.0);`;
  const [value] = evaluateGlsl(renderer, 1, { declarations, body }, uniforms);
  disposeTerrain(uniforms);
  renderer.dispose();
  return value.map((changed, c) => changed / albedo[c]);
}
const WOODS: Vec3 = [0.04, 0.07, 0.03];
const expectRatios = (actual: number[], expected: Vec3) =>
  actual.forEach((ratio, c) => {
    expect(ratio).toBeCloseTo(expected[c], 1);
  });

it('近处按第一幅改色，远处按第二幅', () => {
  expectRatios(changeAt(3_000, WOODS), [2, 1, 1]);
  expectRatios(changeAt(-3_000, WOODS), [1, 1, 1]);
  expectRatios(changeAt(30_000, WOODS), [1, 0.5, 1]);
});

it('还没有当季的颜色时，影像丝毫不变', () => {
  for (const ratio of changeAt(3_000, WOODS, false)) expect(ratio).toBeCloseTo(1, 6);
});

it('树林之间的砂石、屋顶与冰雪不变色', () => {
  for (const [name, albedo] of Object.entries<Vec3>({
    gravel: [0.15, 0.15, 0.14],
    ice: [0.8, 0.82, 0.84],
  }))
    changeAt(3_000, albedo).forEach((ratio) => {
      expect(ratio, name).toBeCloseTo(1, 2);
    });
});
