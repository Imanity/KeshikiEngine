import { DataTexture, Vector3, Vector4, WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { cloudTopLuminance } from '../core/photometry/cloud-sea.ts';
import { apparentAltitude, earthCurve, STANDING } from '../core/terrain/skyline.ts';
import { evaluateGlsl } from './evaluate-glsl.ts';
import { createTerrainUniforms, TERRAIN_DEFINES } from './layers/terrain-uniforms.ts';
import air from './shaders/air.glsl?raw';
import daylight from './shaders/daylight.glsl?raw';
import terrain from './shaders/terrain.glsl?raw';
import { createSkyUniforms, GLSL } from './sky-uniforms.ts';

const SIZE = 32;
const defines = Object.entries(TERRAIN_DEFINES)
  .map(([name, value]) => `#define ${name} ${value}`)
  .join('\n');
const declarations = `precision highp int;\nprecision highp sampler2DArray;\n${defines}
  ${GLSL.clouds}\n${GLSL.view}\n${terrain}\n${daylight}\n${air}
  vec2 cell() { return gl_FragCoord.xy / ${SIZE}.0; }`;

/** 厚度为 12 的低云，没有日月，天光照度为 1 */
function evaluate(body: string, lowCloud: [number, number, number, number]) {
  const renderer = new WebGLRenderer();
  const flat = new DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1);
  flat.needsUpdate = true;
  const uniforms = {
    ...createSkyUniforms(),
    ...createTerrainUniforms(),
    pixelAngle: { value: 1e-3 },
    detail: { value: flat },
    cloudDepths: { value: new Vector3(12, 6, 1) },
    skylight: { value: new Vector3(1, 1, 1) },
    sunDirection: { value: new Vector3(0, 0, -1) },
    moonDirection: { value: new Vector3(0, 0, -1) },
    lowCloud: { value: new Vector4(...lowCloud) },
  };
  const values = evaluateGlsl(renderer, SIZE, { declarations, body }, uniforms);
  flat.dispose();
  renderer.dispose();
  return values;
}
const CURVE = earthCurve(STANDING);
const across = (i: number) => ((i % SIZE) + 0.5) / SIZE;

it('视线到达某一高度的距离：由该处的视高度能算回来', () => {
  const distances = (level: number) =>
    evaluate(
      `float range = 500.0 * pow(60.0, cell().x);
       color = vec4(reachLevel(${level.toFixed(1)} / range - CURVE * range, ${level.toFixed(1)}));`,
      [0, 0, 0, 0],
    );
  for (const level of [-500, 400])
    distances(level).forEach(([found], i) => {
      const range = 500 * 60 ** across(i);
      expect(found / range).toBeCloseTo(1, 2);
      const slope = Math.tan(apparentAltitude(3000, 3000 + level, range));
      expect(Math.abs(slope - (level / range - range * CURVE))).toBeLessThan(5e-4);
    });
});

it('身在云中，山随距离没入云里；云底以下的山不受影响', () => {
  const left = (range: number, slope: number, base: number) =>
    evaluate(
      `vec3 direction = normalize(vec3(0.0, 1.0, ${slope.toFixed(3)}));
       color = vec4(airBefore(lookAlong(direction, ENDLESS), ${range.toFixed(1)}).left, 1.0);`,
      [base, 400, 0.03, 1],
    )[0][1];
  expect(left(50, 0, -300)).toBeCloseTo(Math.exp(-1.5), 2);
  expect(left(1000, 0, -300)).toBeCloseTo(0, 5);
  // 云底在眼睛以上 100 m：坡度 0.1 的视线在约 1 km 处入云，再升高 300 m 才完全变浓
  expect(left(1500, 0.1, 100)).toBeLessThan(1);
  expect(left(900, 0.1, 100)).toBeCloseTo(1, 5);
  expect(left(3900, 0.1, 100)).toBeCloseTo(0, 1);
});

it('云海的亮度与测光所用的平均值相当，近处的山峰露在外面', () => {
  const seen = (range: number) =>
    evaluate(
      `Outlook outlook = lookAlong(normalize(vec3(0.0, 1.0, -0.2)), ENDLESS);
       Air air = airBefore(outlook, ${range.toFixed(1)});
       color = vec4(air.light.g, air.left.g, outlook.cloud.from, 1.0);`,
      [-1200, -500, 0.03, 1],
    )[0];
  const [light, left, from] = seen(1e5);
  const expected = cloudTopLuminance(12, [1, 1, 1], [], 0)[1];
  expect(light / expected).toBeGreaterThan(0.7);
  expect(light / expected).toBeLessThan(1.2);
  expect(left).toBeCloseTo(0, 3);
  expect(from).toBeGreaterThan(2400);
  expect(from).toBeLessThan(4500);
  expect(seen(2000)[1]).toBeCloseTo(1, 5);
});

it('平整云顶受光的亮度与测光所用的相差不到三成', () => {
  for (const height of [0.1, 0.3, 0.9]) {
    const [, luminance] = evaluate(
      `vec3 source = vec3(${Math.sqrt(1 - height * height)}, 0.0, ${height});
       color = vec4(litTop(source, vec3(1.0), vec3(0.0, 0.0, 1.0), normalize(vec3(0.0, 1.0, -0.5)), 1.0), 1.0);`,
      [-1200, -500, 0.03, 1],
    )[0];
    const direction = [Math.sqrt(1 - height * height), 0, height] as const;
    const beams = [{ direction: [...direction], illuminance: [1, 1, 1] }] as Parameters<
      typeof cloudTopLuminance
    >[2];
    const expected = cloudTopLuminance(12, [0, 0, 0], beams, 0)[1];
    expect(Math.abs(luminance / expected - 1), `${height}`).toBeLessThan(0.3);
  }
});
