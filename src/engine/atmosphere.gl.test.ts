import { WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { fromHorizontal } from '../core/astro/horizontal.ts';
import { applyRefraction } from '../core/astro/refraction.ts';
import type { Mat3 } from '../core/math/mat3.ts';
import { angleBetween, combine, cross, normalize, RAD, type Vec3 } from '../core/math/vec3.ts';
import { atmosphereAt, mixParticles } from '../core/photometry/atmosphere.ts';
import { glowRises, shadeUnder } from '../core/photometry/clouds.ts';
import { buildSkyglow } from '../core/photometry/light-pollution.ts';
import { moonShadowAt } from '../core/photometry/moon-shadow.ts';
import { type SkyConditions, skyLuminance } from '../core/photometry/sky-brightness.ts';
import { CLOUD_OPTICAL_DEPTH, cloudRises } from '../core/weather/cloud-layers.ts';
import { evaluateGlsl } from './evaluate-glsl.ts';
import { tableTexture } from './layers/map-texture.ts';
import { createSkyUniforms, GLSL, updateSkyConditions } from './sky-uniforms.ts';
import { SkyView } from './sky-view.ts';

const SIZE = 16;
const AIR_DENSITY = 0.7;
const ELEVATION_M = 1500;

/** 每个像素对应一个方向：横向为方位，纵向为高度 −85° 至 85° */
const directionAt = (column: number, row: number): Vec3 =>
  fromHorizontal(((column + 0.5) / SIZE) * 2 * Math.PI, (((row + 0.5) / SIZE) * 170 - 85) * RAD);

const DIRECTION = `
  vec2 cell = gl_FragCoord.xy / ${SIZE}.0;
  float azimuth = cell.x * 2.0 * ${Math.PI};
  float altitude = radians(cell.y * 170.0 - 85.0);
  vec3 direction = vec3(cos(altitude) * sin(azimuth), cos(altitude) * cos(azimuth), sin(altitude));`;

/** 透过铺满天空的一层云看到的亮度 */
const BEHIND_CLOUD = `
  uniform sampler2D overcastGlow;
  vec3 behindCloud(int layer, float depth, vec3 direction) {
    vec3 mirrored = vec3(direction.xy, abs(direction.z));
    float glow = sampleSky(overcastGlow, direction)[layer];
    vec4 cloud = cloudLight(layer, depth, mirrored, airlight(direction, vec2(1.0)), dullAir(direction, mirrored.z), glow);
    return exposedSky(direction, vec2(1.0)) * cloud.a + cloud.rgb;
  }`;

function evaluate(expression: string, sky?: SkyConditions, exposure = 1) {
  const renderer = new WebGLRenderer();
  const uniforms = createSkyUniforms();
  const skyView = new SkyView(uniforms);
  uniforms.airDensity.value = AIR_DENSITY;
  uniforms.exposure.value = exposure;
  if (sky) {
    updateSkyConditions(uniforms, sky);
    if (sky.skyglow) {
      uniforms.skyglow.value = tableTexture(sky.skyglow.sky);
      const rises = sky.clouds ? glowRises(sky.clouds) : cloudRises(ELEVATION_M);
      uniforms.overcastGlow.value = tableTexture(sky.skyglow.overcast(rises));
    }
    skyView.render(renderer, sky, exposure);
  }
  const values = evaluateGlsl(
    renderer,
    SIZE,
    {
      declarations: `${GLSL.clouds}\n${BEHIND_CLOUD}`,
      body: `${DIRECTION} color = vec4(${expression}, 1.0);`,
    },
    uniforms,
  );
  skyView.dispose();
  renderer.dispose();
  return values.map((value, i) => ({
    direction: directionAt(i % SIZE, Math.floor(i / SIZE)),
    value,
  }));
}

const IDENTITY: Mat3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const SCENES: [name: string, sunAltitude: number, moonAltitude: number, exposure: number][] = [
  ['白天', 40, -30, 1e-4],
  ['日落', 0, -30, 1e-3],
  ['晨昏', -8, 20, 1],
  ['月夜', -50, 45, 30],
  ['无月的夜晚', -50, -30, 100],
];
const conditions = (
  sunAltitude: number,
  moonAltitude: number,
  haze = 1,
  dustDepth = 0,
): SkyConditions => ({
  ...atmosphereAt(ELEVATION_M, mixParticles(haze, dustDepth)),
  elevationM: ELEVATION_M,
  sun: { direction: fromHorizontal(1, sunAltitude * RAD), magnitude: -26.7 },
  moon: { direction: fromHorizontal(4, moonAltitude * RAD), magnitude: -11 },
  moonShadow: null,
  skyglow: null,
  clouds: null,
});
/** 只有正东有灯光 */
const SKYGLOW = buildSkyglow(({ longitude }) => (longitude > 2.01 ? 2e-3 : 1e-5), {
  latitude: 0.5,
  longitude: 2,
  elevationM: ELEVATION_M,
});

function compare(expression: string, sky: SkyConditions, exposure: number, tolerance: number) {
  for (const { direction, value } of evaluate(expression, sky, exposure)) {
    const expected = skyLuminance(direction, sky);
    for (let c = 0; c < 3; c++)
      expect(Math.abs(value[c] / exposure / expected[c] - 1), `${direction}`).toBeLessThan(
        tolerance,
      );
  }
}

// 曝光取各场景的典型值，以检验半精度查找表的量程
it.each(SCENES)('%s的天空亮度，查找表与 TypeScript 相差小于 3%', (_, sun, moon, exposure) => {
  compare('exposedSky(direction, vec2(1.0))', conditions(sun, moon), exposure, 0.03);
});

it.each(SCENES)('%s有霾、有光污染、太阳活动强时同样相差小于 3%', (_, sun, moon, exposure) => {
  const sky = { ...conditions(sun, moon, 4), skyglow: SKYGLOW, solarFluxSfu: 180 };
  compare('exposedSky(direction, vec2(1.0))', sky, exposure, 0.03);
});

it.each(SCENES)('%s有沙尘时同样相差小于 3%%', (_, sun, moon, exposure) => {
  compare('exposedSky(direction, vec2(1.0))', conditions(sun, moon, 2, 1.5), exposure, 0.03);
});

it.each(SCENES.flatMap((scene) => [0, 1, 2].map((layer) => [layer, ...scene] as const)))(
  '第 %d 层云在%s的亮度相差小于 3%',
  (layer, _, sun, moon, exposure) => {
    const cover: Vec3 = [0, 0, 0];
    cover[layer] = 1;
    const clouds = {
      cover,
      rises: cloudRises(ELEVATION_M),
      depths: CLOUD_OPTICAL_DEPTH,
      shade: shadeUnder(cover, CLOUD_OPTICAL_DEPTH),
      skylight: [1, 1, 1] satisfies Vec3,
      shroud: 0.6,
      ambient: [0.2, 0.3, 0.4] satisfies Vec3,
      slab: null,
      lampsPassed: 0.7,
    };
    const depth = CLOUD_OPTICAL_DEPTH[layer].toFixed(3);
    const sky = { ...conditions(sun, moon, 2), skyglow: SKYGLOW, clouds };
    compare(`behindCloud(${layer}, ${depth}, direction)`, sky, exposure, 0.03);
  },
);

// 本影宽一百多千米：机位在影中，远处的天空却在影外，左右也不对称
it.each([
  ['日偏食', 0.7],
  ['日全食', 0.02],
  ['刚生光', 0.06],
])('%s的天空亮度，查找表与 TypeScript 相差小于 3%', (_, apart) => {
  const sky = conditions(40, 40);
  const [sun, moon] = [0.267, 0.282].map((radiusDeg, i) => ({
    direction: combine(
      [1, sky.sun.direction],
      [i * apart * 0.549 * RAD, normalize(cross(sky.sun.direction, [0, 0, 1]))],
    ),
    magnitude: -26.7,
    distanceAu: i ? 0.0024 : 1,
    angularRadius: radiusDeg * RAD,
    phaseAngle: 0,
  }));
  const moonShadow = moonShadowAt(sun, moon, IDENTITY);
  if (!moonShadow) throw new Error('没有日食');
  const dark: SkyConditions = {
    ...sky,
    sun: { ...sky.sun, magnitude: Number.POSITIVE_INFINITY },
    moon: { ...sky.moon, magnitude: 0 },
    moonShadow,
  };
  compare('exposedSky(direction, vec2(1.0))', dark, apart > 0.5 ? 1e-4 : 0.01, 0.03);
});

it('折射与 TypeScript 相差小于 20″，且反向变换可还原到 1′ 以内', () => {
  for (const { direction, value } of evaluate('applyRefraction(direction)'))
    expect(
      angleBetween(normalize(value), applyRefraction(direction, AIR_DENSITY)) / RAD,
    ).toBeLessThan(20 / 3600); // 软件渲染的三角函数本身有约 10″ 误差
  for (const { direction, value } of evaluate('removeRefraction(applyRefraction(direction))'))
    expect(angleBetween(normalize(value), direction) / RAD).toBeLessThan(1 / 60);
});
