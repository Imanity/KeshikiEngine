import {
  type DepthTexture,
  Matrix3,
  Matrix4,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { BUILT_UP_SPAN_M } from '../core/buildings/built-up.ts';
import type { Vec3 } from '../core/math/vec3.ts';
import { airglowAt } from '../core/photometry/airglow.ts';
import { glowBlur, MAGNITUDES_PER_DEPTH } from '../core/photometry/atmosphere.ts';
import { beamThroughClouds, CLOUD } from '../core/photometry/clouds.ts';
import { LIMB_DARKENING } from '../core/photometry/discs.ts';
import { DSS_H_ALPHA, DSS_MAX_LUMINANCE } from '../core/photometry/dss.ts';
import { H_ALPHA_RESPONSE } from '../core/photometry/h-alpha.ts';
import { LOWEST_ROOT, MEDIUM } from '../core/photometry/light-path.ts';
import { LAMP_COLOR } from '../core/photometry/light-pollution.ts';
import { H_ALPHA_MAP, SKY_MAP } from '../core/photometry/luminance-map.ts';
import { PROFILE_SIZE } from '../core/photometry/moon-shadow.ts';
import { ASYMMETRY, DULL_GROUND } from '../core/photometry/phase.ts';
import { TO_SRGB, VIEW_STEPS } from '../core/photometry/scattering.ts';
import type { LightSource, SkyConditions } from '../core/photometry/sky-brightness.ts';
import { magnitudeToIlluminance } from '../core/photometry/units.ts';
import { DETAIL_SIZE } from '../core/terrain/surface-noise.ts';
import { CLOUD_OPTICAL_DEPTH } from '../core/weather/cloud-layers.ts';
import { NOISE_SIZE } from '../core/weather/cloud-noise.ts';
import { totalCover } from '../core/weather/forecast.ts';
import type { FrameState } from './frame.ts';
import { emptyTable, placeholder } from './layers/map-texture.ts';
import atmosphere from './shaders/atmosphere.glsl?raw';
import clouds from './shaders/clouds.glsl?raw';
import hAlpha from './shaders/h-alpha.glsl?raw';
import phase from './shaders/phase.glsl?raw';
import projection from './shaders/projection.glsl?raw';
import scattering from './shaders/scattering.glsl?raw';
import skyBrightness from './shaders/sky-brightness.glsl?raw';
import skyMap from './shaders/sky-map.glsl?raw';
import table from './shaders/table.glsl?raw';
import view from './shaders/view.glsl?raw';
import { FARTHEST_ANGLE } from './sky-camera.ts';

/** 散射查找表的分辨率：相对方位 × 高度 */
export const SKY_VIEW_SIZE = [96, 128] as const;
/** 建筑的影子分为几幅，各自覆盖到多远，米：近处清晰，远处粗略 */
export const SHADOW_SPANS_M = [100, 600, 3000];
/** 离眼睛不到这么远的建筑不画；越小，远处的深度越不精确，米 */
const NEAREST_DEPTH_M = 1;
/** 同时处理底片光晕的亮星数；20° 视场内亮于 4 等的星很少超过此数 */
export const MAX_HALOS = 16;

const vector = (values: readonly number[]) => `vec${values.length}(${values.join(', ')})`;
/** 指数形式一定是合法的 GLSL 浮点字面量 */
const literal = (value: number | Vec3) =>
  typeof value === 'number' ? value.toExponential(8) : vector(value);

/** 物理常数只在 core 中定义一次，由此注入着色器 */
const constants = Object.entries({
  PI: Math.PI,
  ASYMMETRY,
  DULL_GROUND,
  LOWEST_ROOT,
  MAP_FLOOR: SKY_MAP.floor,
  MAP_STRETCH: SKY_MAP.stretch,
  H_ALPHA_FLOOR: H_ALPHA_MAP.floor,
  H_ALPHA_STRETCH: H_ALPHA_MAP.stretch,
  DSS_H_ALPHA_THRESHOLD: DSS_H_ALPHA.threshold,
  DSS_MAX_LUMINANCE,
  DSS_H_ALPHA_SLOPE: DSS_H_ALPHA.slope,
  LAMP_COLOR,
  LIMB_DARKENING,
  NEAREST_DEPTH_M,
  FARTHEST_COSINE: Math.cos(FARTHEST_ANGLE),
  BUILT_UP_SPAN_M,
  CLOUD_OPTICAL_DEPTH,
  NOISE_SIZE,
  DETAIL_SIZE,
  ASYMMETRY_CLOUD: CLOUD.ASYMMETRY,
  DIFFUSE_COSINE: CLOUD.DIFFUSE_COSINE,
  LOWEST_COSINE: CLOUD.LOWEST_COSINE,
  TERMINATOR: CLOUD.TERMINATOR,
  ...MEDIUM,
})
  .map(([name, value]) => `#define ${name} ${literal(value)}`)
  .concat(
    `#define VIEW_STEPS ${VIEW_STEPS}`,
    `#define MAX_HALOS ${MAX_HALOS}`,
    `#define PROFILE_SIZE ${PROFILE_SIZE}`,
    `#define SHADOW_MAPS ${SHADOW_SPANS_M.length}`,
    `#define SKY_VIEW_SIZE ivec2(${SKY_VIEW_SIZE.join(', ')})`,
    // 按列填入原矩阵的行，因此使用时左乘：颜色 * TO_SRGB
    `#define TO_SRGB mat3(${TO_SRGB.map(vector).join(', ')})`,
  )
  .join('\n');

const skyBrightnessWithTables = `${constants}\n${table}\n${atmosphere}\n${phase}\n${skyBrightness}`;

/** 供各图层着色器引用的公共片段，前者是后者的依赖 */
export const GLSL = {
  constants,
  phase,
  atmosphere,
  scattering: `${constants}\n${table}\n${scattering}`,
  skyBrightness: skyBrightnessWithTables,
  clouds: `${skyBrightnessWithTables}\n${scattering}\n${clouds}`,
  skyMap: `${constants}\n${skyMap}`,
  hAlpha: `${constants}\n${skyMap}\n${hAlpha}`,
  view: `${projection}\n${view}`,
};

const texture = () => ({ value: null as Texture | null });

/** 所有图层共享的 uniform，每帧只更新一次。各材质引用同一组对象。 */
export const createSkyUniforms = () => ({
  exposure: { value: 1 },
  /** 肉眼模式 */
  eye: { value: false },
  pixelAngle: { value: 1 },
  viewport: { value: new Vector2() },
  halfExtent: { value: new Vector2() },
  k: { value: 1 },
  viewBasis: { value: new Matrix3() },
  celestial: { value: new Matrix3() },
  airDensity: { value: 1 },
  extinction: { value: new Vector3() },
  rayleighDepth: { value: new Vector3() },
  aerosolDepth: { value: new Vector3() },
  haze: { value: new Vector3() },
  mist: { value: new Vector3() },
  sunDirection: { value: new Vector3() },
  moonDirection: { value: new Vector3() },
  /** 正有日食 */
  eclipsed: { value: false },
  /** 散射查找表，由 SkyView 每帧重绘 */
  scatteredSmooth: texture(),
  scatteredAerosol: texture(),
  transmittanceTable: texture(),
  multipleTable: texture(),
  aerosolDimming: { value: new Vector3(1, 1, 1) },
  aerosolScattering: { value: new Vector3() },
  aerosolDiffusing: { value: new Vector3() },
  glowBlur: { value: new Vector2() },
  siteAltitude: { value: 0 },
  /** 光污染，由 SkyGlowLayer 写入 */
  skyglow: { value: emptyTable() as Texture },
  overcastGlow: { value: emptyTable() as Texture },
  beamIlluminance: { value: new Vector2() },
  /** 日光、月光穿过云层后剩余的比例 */
  beamPassed: { value: new Vector2(1, 1) },
  cloudRises: { value: new Vector3(1, 1, 1) },
  cloudDepths: { value: new Vector3() },
  cloudShade: { value: new Vector3() },
  clearSkylight: { value: new Vector3() },
  shroud: { value: 0 },
  lampsPassed: { value: 1 },
  /** 低云的底与顶，相对眼睛，米；衰减系数，1/m；云量 */
  lowCloud: { value: new Vector4() },
  lowCloudDrift: { value: new Vector2() },
  ambient: { value: new Vector3() },
  clearance: { value: new Vector2(1, 1) },
  airglow: { value: new Vector3() },
  /** 银河底图，由 DiffuseLightLayer 载入；影像图层据此扣除重复的星光 */
  milkyWay: { value: placeholder([0, 0, 0]) as Texture },
  milkyWayWeight: { value: 0 },
  /** Hα 强度，由 DiffuseLightLayer 载入；影像图层据此换算底片中的 Hα */
  hAlpha: { value: placeholder([0, 0, 0]) as Texture },
  /** 1 瑞利的 Hα 在当前相机中等效的亮度 */
  hAlphaResponse: { value: new Vector3() },
  /** 9–11 等恒星已逐颗绘出的比例，由 FaintStarsLayer 写入；其余由抹匀的底图代表 */
  resolvedStars: { value: 0 },
  /** 画面中已由巡天影像代表的比例，由 SurveyLayer 写入；其余的星云由低分辨率贴图代表 */
  resolvedNebulae: { value: 0 },
  /** 画面内亮星在底片上的光晕：J2000 方向与强度（亮度 × 角距²，线性 RGB），由 StarsLayer 写入 */
  haloCenters: { value: Array.from({ length: MAX_HALOS }, () => new Vector3()) },
  haloStrengths: { value: Array.from({ length: MAX_HALOS }, () => new Vector3()) },
  haloCount: { value: 0 },
  skylight: { value: new Vector3() },
  /** 被云遮住的天空的比例 */
  cloudiness: { value: 0 },
  /** 上下颠倒的天空及其尺寸，由 Mirror 写入 */
  mirror: texture(),
  mirrorSize: { value: new Vector2(1, 1) },
  /** 正在画倒影时，把建筑抬高这么多，米；由 Mirror 写入 */
  mirrorRise: { value: 0 },
  /** 各处建筑的密集程度、其中心相对机位的位移，与灯光的平均照度，由 BuildingsLayer 写入 */
  builtUp: { value: placeholder([0, 0, 0]) as Texture },
  builtUpCenter: { value: new Vector2() },
  streetLight: { value: new Vector3() },
  /** 路灯亮着的程度，0–1 */
  lampsLit: { value: 0 },
  /** 建筑的影子，由 BuildingShadows 写入；shadowDirection 为投下影子的光源，没有时为零矢量 */
  buildingShadow: { value: null as DepthTexture | null },
  shadowMatrices: { value: Array.from({ length: SHADOW_SPANS_M.length }, () => new Matrix4()) },
  shadowDirection: { value: new Vector3() },
});

export type SkyUniforms = ReturnType<typeof createSkyUniforms>;

export const setRows = (matrix: Matrix3, [a, b, c]: [Vec3, Vec3, Vec3]) =>
  matrix.set(...a, ...b, ...c);

const NO_SLAB = [0, 0, 0, 0] as const;

/** 决定天空与云亮度的各项条件；光污染的查找表另由 SkyGlowLayer 写入 */
export function updateSkyConditions(uniforms: SkyUniforms, sky: SkyConditions) {
  uniforms.rayleighDepth.value.set(...sky.rayleigh).divideScalar(MAGNITUDES_PER_DEPTH);
  uniforms.aerosolDepth.value.set(...sky.aerosol).divideScalar(MAGNITUDES_PER_DEPTH);
  uniforms.aerosolDimming.value.set(...sky.particles.dimming);
  uniforms.aerosolScattering.value.set(...sky.particles.scattering);
  uniforms.aerosolDiffusing.value.set(...sky.particles.diffusing);
  const blur = ({ direction }: LightSource) =>
    glowBlur(direction[2], sky.elevationM, sky.particles);
  uniforms.glowBlur.value.set(blur(sky.sun), blur(sky.moon));
  uniforms.siteAltitude.value = sky.elevationM / 1000;
  uniforms.airglow.value.set(...airglowAt(sky.solarFluxSfu));
  uniforms.sunDirection.value.set(...sky.sun.direction);
  uniforms.moonDirection.value.set(...sky.moon.direction);
  uniforms.eclipsed.value = sky.moonShadow !== null;
  uniforms.beamIlluminance.value.set(
    magnitudeToIlluminance(sky.sun.magnitude),
    magnitudeToIlluminance(sky.moon.magnitude),
  );
  const passed = ({ direction }: LightSource) =>
    sky.clouds ? beamThroughClouds(sky.clouds, direction[2]) : 1;
  uniforms.beamPassed.value.set(passed(sky.sun), passed(sky.moon));
  uniforms.shroud.value = sky.clouds?.shroud ?? 0;
  uniforms.lampsPassed.value = sky.clouds?.lampsPassed ?? 1;
  const slab = sky.clouds?.slab;
  uniforms.lowCloud.value.set(
    ...(slab ? ([slab.baseM, slab.topM, slab.extinction, slab.cover] as const) : NO_SLAB),
  );
  if (!sky.clouds) return;
  uniforms.ambient.value.set(...sky.clouds.ambient);
  uniforms.cloudRises.value.set(...sky.clouds.rises);
  uniforms.cloudDepths.value.set(...sky.clouds.depths);
  uniforms.cloudShade.value.set(...sky.clouds.shade);
  uniforms.clearSkylight.value.set(...sky.clouds.skylight);
}

export function updateSkyUniforms(uniforms: SkyUniforms, frame: FrameState) {
  const { view, atmosphere: air, sky } = frame;
  uniforms.exposure.value = frame.exposure;
  uniforms.eye.value = frame.viewing === 'eye';
  uniforms.hAlphaResponse.value.set(
    ...H_ALPHA_RESPONSE[frame.viewing === 'eye' ? 'eye' : frame.cameraBody],
  );
  uniforms.pixelAngle.value = view.pixelAngle;
  uniforms.viewport.value.set(frame.width, frame.height);
  uniforms.halfExtent.value.set(...view.halfExtent);
  uniforms.k.value = view.k;
  setRows(uniforms.viewBasis.value, [view.right, view.up, view.forward]).transpose();
  setRows(uniforms.celestial.value, frame.celestial);
  uniforms.airDensity.value = frame.airDensity;
  uniforms.extinction.value.set(...air.extinction);
  uniforms.haze.value.set(...air.haze);
  uniforms.mist.value.set(...air.mist);
  updateSkyConditions(uniforms, sky);
  uniforms.clearance.value.set(...frame.clearance);
  uniforms.skylight.value.set(...frame.lighting.skylight);
  uniforms.cloudiness.value = sky.clouds ? totalCover(sky.clouds.cover) : 0;
  const [east, north] = frame.weather?.drift[0] ?? [0, 0];
  uniforms.lowCloudDrift.value.set(east * 1000, north * 1000);
}
