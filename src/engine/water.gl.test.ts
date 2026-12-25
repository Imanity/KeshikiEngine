import { type IUniform, Vector3, WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { dullness } from '../core/photometry/clouds.ts';
import { apparentAltitude } from '../core/terrain/skyline.ts';
import { fresnel, viewRoughSurface } from '../core/water/rough-surface.ts';
import { slopeVariance } from '../core/water/waves.ts';
import { evaluateGlsl } from './evaluate-glsl.ts';
import type { FrameState } from './frame.ts';
import { createTerrainUniforms, TERRAIN_DEFINES } from './layers/terrain-uniforms.ts';
import { createWaterUniforms, setWaves, WATER_DEFINES } from './layers/water-uniforms.ts';
import air from './shaders/air.glsl?raw';
import daylight from './shaders/daylight.glsl?raw';
import terrain from './shaders/terrain.glsl?raw';
import water from './shaders/water.glsl?raw';
import { createSkyUniforms, GLSL } from './sky-uniforms.ts';

const SIZE = 64;
const defines = Object.entries({ ...TERRAIN_DEFINES, ...WATER_DEFINES })
  .map(([name, value]) => `#define ${name} ${value}`)
  .join('\n');
const declarations = `precision highp int;\nprecision highp sampler2DArray;\n${defines}
  ${GLSL.clouds}\n${GLSL.view}\n${terrain}\n${daylight}\n${air}\n${water}
  vec2 cell() { return gl_FragCoord.xy / ${SIZE}.0; }`;

function evaluate(body: string, others: Record<string, IUniform> = {}, windMps = 5) {
  const renderer = new WebGLRenderer();
  const uniforms = {
    ...createSkyUniforms(),
    ...createTerrainUniforms(),
    ...createWaterUniforms(),
    ...others,
  };
  setWaves(uniforms, {
    wind: { speed: windMps, toward: 1, source: 'manual' },
    motionShutterS: 0,
    animate: false,
    now: 0,
  } as FrameState);
  const values = evaluateGlsl(renderer, SIZE, { declarations, body }, uniforms);
  uniforms.roughSurface.value.dispose();
  renderer.dispose();
  return values;
}
const cellOf = (i: number) => [((i % SIZE) + 0.5) / SIZE, (Math.floor(i / SIZE) + 0.5) / SIZE];
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

it('反射率与 TypeScript 一致', () => {
  evaluate('color = vec4(fresnel(cell().x));').forEach(([value], i) => {
    expect(value).toBeCloseTo(fresnel(cellOf(i)[0]), 4);
  });
  const rough = evaluate('color = roughView(cell().x * 1.5, cell().y * 0.24);');
  rough.forEach(([reflectance, lift, spread], i) => {
    const [x, y] = cellOf(i);
    const expected = viewRoughSurface(x * 1.5, y * 0.24);
    expect(Math.abs(reflectance - expected.reflectance)).toBeLessThan(0.03);
    expect(Math.abs(lift - expected.lift)).toBeLessThan(0.02);
    expect(Math.abs(spread - expected.spread)).toBeLessThan(0.02);
  });
});

it('远处融入的颜色由晴空逐渐变为云影里的空气', () => {
  // 没有设置日月，晴空只剩暗夜的微光
  const farAway = (shroud: number) =>
    evaluate('color = vec4(airBefore(lookAlong(vec3(0.0, 1.0, 0.0), ENDLESS), 1e6).light, 1.0);', {
      haze: { value: new Vector3(1e-3, 1e-3, 1e-3) },
      ambient: { value: new Vector3(1, 1, 1) },
      shroud: { value: shroud },
    })[0][1];
  for (const shroud of [0, 0.4, 1]) expect(farAway(shroud)).toBeCloseTo(shroud * dullness(0), 2);
});

it('到达水面的距离：由该处的视高度能算回来', () => {
  const values = evaluate(`float range = 20.0 * pow(400.0, cell().x);
    float level = -1.5 - 60.0 * cell().y;
    float altitude = atan(level / range - CURVE * range);
    color = vec4(planeRange(altitude, level), altitude, level, 1.0);`);
  values.forEach(([found, altitude, level], i) => {
    const range = 20 * 400 ** cellOf(i)[0];
    // 接近海平线处，视线与水面几乎平行，距离本就无从确定
    if (range > 0.7 * Math.sqrt(-level * 2 * 6_371_000)) return;
    expect(found / range).toBeCloseTo(1, 2);
    expect(Math.abs(altitude - apparentAltitude(100 - level, 100, range))).toBeLessThan(2e-4);
  });
});

describe('波浪', () => {
  const measure = (footprintM: number, windMps: number) => {
    const values = evaluate(
      // 取样点的间隔与各波长都不成比例
      `vec2 offset = vec2(dot(gl_FragCoord.xy, vec2(7.31, 471.7)), dot(gl_FragCoord.xy, vec2(389.3, -11.9)));
       Wavelets waves = waveletsAt(offset, vec2(${footprintM}, 0.0), vec2(0.0, ${footprintM}), true);
       color = vec4(waves.slope, waves.variance, 1.0);`,
      {},
      windMps,
    );
    const resolved = sum(values.map(([x, y]) => x * x + y * y)) / values.length;
    return { resolved, rest: values[0][2] };
  };

  it.each([3, 8])('风速 %d m/s：无论远近，看得清的起伏与归入粗糙程度的合计不变', (windMps) => {
    const [near, middle, far] = [0.0001, 0.1, 200].map((m) => measure(m, windMps));
    const total = slopeVariance(windMps);
    for (const { resolved, rest } of [near, middle, far])
      expect((resolved + rest) / total).toBeCloseTo(1, 1);
    expect(near.rest / total).toBeLessThan(0.05);
    expect(far.resolved / total).toBeLessThan(0.05);
  });
});

describe('日月的光路', () => {
  const VARIANCE = slopeVariance(5) + 0.003;
  const deviation = Math.sqrt(VARIANCE / 2);
  /** 光源在正北，高度为 altitude；朝向眼睛的方向以高度角与相对正南的方位表示 */
  const glint = (altitude: number, elevation: string, azimuth: string) =>
    evaluate(`float e = ${elevation}, a = ${azimuth};
      vec3 toEye = vec3(sin(a) * cos(e), -cos(a) * cos(e), sin(e));
      vec3 toLight = vec3(0.0, ${Math.cos(altitude)}, ${Math.sin(altitude)});
      Wavelets waves = Wavelets(vec2(0.0), ${VARIANCE});
      float facing = roughView(e, sqrt(0.5 * waves.variance)).a;
      color = vec4(glint(toEye, toLight, vec3(1.0), waves, facing).g, e, a, 1.0);`);

  it.each([35, 60])('高度 %d° 时，反射到各方向的光合计等于射入的光乘反射率', (altitudeDeg) => {
    const altitude = altitudeDeg * RAD;
    const values = glint(altitude, 'cell().y * 1.5707963', '(cell().x - 0.5) * 6.2831853');
    const step = (Math.PI / 2 / SIZE) * ((2 * Math.PI) / SIZE);
    const reflected = sum(values.map(([light, e]) => light * Math.sin(e) * Math.cos(e) * step));
    const expected = Math.sin(altitude) * viewRoughSurface(altitude, deviation).reflectance;
    expect(reflected / expected).toBeGreaterThan(0.95);
    expect(reflected / expected).toBeLessThan(1.05);
  });

  it('横向的宽度由坡度决定：偏离方位角 φ 处需要的坡度为 sin(φ/2) / tan h', () => {
    const altitude = 20 * RAD;
    const values = glint(altitude, String(altitude), '(gl_FragCoord.x - 0.5) * 0.004');
    const [peak] = values[0];
    const row = values.slice(0, SIZE);
    /** 正态分布在 √2 倍标准差处降到 1/e */
    const expected = 2 * Math.asin(Math.SQRT2 * deviation * Math.tan(altitude));
    const nearest = row.reduce((best, value) =>
      Math.abs(value[2] - expected) < Math.abs(best[2] - expected) ? value : best,
    );
    expect(nearest[0] / peak).toBeCloseTo(Math.exp(-1), 1);
  });
});
