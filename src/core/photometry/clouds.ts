import { smoothstep } from '../math/smoothstep.ts';
import { dot, type Vec3 } from '../math/vec3.ts';
import { CLOUD_OPTICAL_DEPTH } from '../weather/cloud-layers.ts';
import {
  AEROSOL_SCALE_HEIGHT_M,
  type Atmosphere,
  airmass,
  RAYLEIGH_SCALE_HEIGHT_M,
} from './atmosphere.ts';
import { directLight, EARTH } from './light-path.ts';
import { distanceToRise, LAMP_COLOR, type Skyglow, sampleSky } from './light-pollution.ts';
import { toSrgb } from './scattering.ts';

/**
 * 云的亮度：阳光、月光与天光从上方透下来，地面灯光从下方反射回来。
 * 与 shaders/clouds.glsl 一致，由 clouds.gl.test.ts 校验。
 */
export const CLOUD = {
  /** 云滴相函数的不对称因子，典型值 */
  ASYMMETRY: 0.85,
  /** 漫射光的等效入射角余弦 */
  DIFFUSE_COSINE: 0.6,
  /** 光线贴着云层时会从侧面照进来，因此入射角余弦不低于此值；经验值 */
  LOWEST_COSINE: 0.1,
  /** 光源在云层所在处的高度正弦越过此值，照亮的一面由底部转为顶部 */
  TERMINATOR: 0.03,
};

export interface Clouds {
  /** 低、中、高云的云量，0–1 */
  cover: Vec3;
  /** 各层云底高出机位的距离，km */
  rises: Vec3;
  /** 上方各层云平均透下的光 */
  shade: Vec3;
  /** 晴空的漫射光在水平面上的照度，lx */
  skylight: Vec3;
}

/** 照亮云层的平行光 */
interface Beam {
  direction: Vec3;
  /** lx */
  illuminance: number;
}

export interface CloudScene extends Pick<Atmosphere, 'rayleigh' | 'aerosol' | 'aerosolScale'> {
  elevationM: number;
  beams: Beam[];
  skyglow: Skyglow | null;
  clouds: Clouds;
}

/**
 * 云层透过的光占入射光的比例，含直射部分。
 * 由 Eddington 近似（Shettle & Weinman 1970）推导：无吸收、上下边界没有漫射光射入，
 * 前向散射按相似关系折算为较小的光学厚度。与独立的光子模拟核对过，见测试。
 */
export function cloudTransmission(depth: number, cosine: number) {
  const scaled = (1 - CLOUD.ASYMMETRY) * depth;
  const [sum, difference] = [2 / 3 + cosine, 2 / 3 - cosine];
  return (sum + difference * Math.exp(-scaled / cosine)) / (4 / 3 + scaled);
}

const diffuseTransmission = (depth: number) => cloudTransmission(depth, CLOUD.DIFFUSE_COSINE);

/** 多次散射的光随视线的变化：薄云斜着看更厚，因而更亮；厚云则各方向一致 */
const limbFactor = (depth: number, slant: number) =>
  (1 - Math.exp(-slant)) / (1 - Math.exp(-depth / CLOUD.DIFFUSE_COSINE));

/** 各层云从上方受到的光，因更高的云遮挡而减弱 */
export function shadeUnder(cover: Vec3): Vec3 {
  const passed = cover.map((c, i) => 1 - c * (1 - diffuseTransmission(CLOUD_OPTICAL_DEPTH[i])));
  return [passed[1] * passed[2], passed[2], 1];
}

/** 直射光穿过全部云层后平均剩余的比例 */
export const beamThroughClouds = (cover: Vec3, sinAltitude: number) =>
  cover.reduce(
    (left, c, i) =>
      left *
      (1 - c + c * Math.exp(-CLOUD_OPTICAL_DEPTH[i] / Math.max(CLOUD.LOWEST_COSINE, sinAltitude))),
    1,
  );

/** Henyey & Greenstein 1941 */
function cloudPhase(cosAngle: number) {
  const g = CLOUD.ASYMMETRY;
  return (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * cosAngle) ** 1.5);
}

/** 云层对平行光的散射，已乘光源照度 1 */
function scatterBeam(depth: number, slant: number, cosSource: number, cosAngle: number) {
  const incidence = Math.max(CLOUD.LOWEST_COSINE, Math.abs(cosSource));
  const path = depth / incidence;
  // 只散射一次的光保留方向性，形成日月周围的亮边。平行平面层单次散射的解
  const excess = slant - path;
  const escaping =
    Math.abs(excess) < 0.01 ? Math.exp(-path) : (Math.exp(-path) - Math.exp(-slant)) / excess;
  const once = cloudPhase(cosAngle) * slant * escaping;
  const transmitted = cloudTransmission(depth, incidence);
  const fromAbove = Math.max(0, transmitted - Math.exp(-path) * (1 + path));
  const lit = smoothstep(-CLOUD.TERMINATOR, CLOUD.TERMINATOR, cosSource);
  const repeated = lit * fromAbove + (1 - lit) * (1 - transmitted);
  return once + (incidence / Math.PI) * repeated * limbFactor(depth, slant);
}

/**
 * 某一层云在给定光学厚度下的亮度（cd/m²，线性 RGB）与透过率。
 * airlight 为同方向晴空中被照亮的空气；云层以下的那部分仍在云的前面。
 */
export function cloudLight(
  layer: number,
  depth: number,
  direction: Vec3,
  airlight: Vec3,
  scene: CloudScene,
): { light: Vec3; through: number } {
  const { clouds, rayleigh, aerosol, aerosolScale, elevationM, beams, skyglow } = scene;
  const sinView = Math.abs(direction[2]);
  const mirrored: Vec3 = [direction[0], direction[1], sinView];
  const r = EARTH + elevationM / 1000;
  const rise = clouds.rises[layer];
  const distance = distanceToRise(elevationM / 1000, sinView, rise);
  const slant = (depth * (r + rise)) / (r * sinView + distance);
  const through = Math.exp(-slant);

  const byBeams: Vec3 = [0, 0, 0];
  for (const { direction: source, illuminance } of beams) {
    const cosAngle = dot(mirrored, source);
    const cosSource = (r * source[2] + distance * cosAngle) / (r + rise);
    const amount = illuminance * scatterBeam(depth, slant, cosSource, cosAngle);
    directLight(r + rise, cosSource, aerosolScale).forEach((share, c) => {
      byBeams[c] += share * amount;
    });
  }
  const transmitted = diffuseTransmission(depth);
  const limb = limbFactor(depth, slant);
  // 未经散射的天光已计入云后的背景
  const skylight = ((transmitted - Math.exp(-depth / CLOUD.DIFFUSE_COSINE)) * limb) / Math.PI;
  // 灯光照亮的亮度以完全阴天为准，薄云按反射率折算
  const reflected =
    limb *
    ((1 - transmitted) / (1 - diffuseTransmission(CLOUD_OPTICAL_DEPTH[0]))) *
    (skyglow ? sampleSky(skyglow.overcast, direction)[layer] : 0);
  const below = [
    1 - Math.exp(-rise / (RAYLEIGH_SCALE_HEIGHT_M / 1000)),
    1 - Math.exp(-rise / (AEROSOL_SCALE_HEIGHT_M / 1000)),
  ];
  const light = toSrgb(byBeams).map((beam, c) => {
    const near = rayleigh[c] * below[0] + aerosol[c] * below[1];
    const own =
      clouds.shade[layer] * (beam + clouds.skylight[c] * skylight) + LAMP_COLOR[c] * reflected;
    const front = (near / (rayleigh[c] + aerosol[c])) * (1 - through) * airlight[c];
    return own * 10 ** (-0.4 * near * airmass(sinView)) + front;
  }) as Vec3;
  return { light, through };
}

/** 隔着云层看到的平均亮度：按云量与典型厚度混合，用于测光与地面照明。 */
export function behindClouds(
  luminance: Vec3,
  direction: Vec3,
  airlight: Vec3,
  scene: CloudScene,
): Vec3 {
  return [2, 1, 0].reduce<Vec3>((behind, layer) => {
    const cover = scene.clouds.cover[layer];
    if (cover === 0) return behind;
    const depth = CLOUD_OPTICAL_DEPTH[layer];
    const { light, through } = cloudLight(layer, depth, direction, airlight, scene);
    return behind.map(
      (value, c) => value * (1 - cover + cover * through) + cover * light[c],
    ) as Vec3;
  }, luminance);
}
