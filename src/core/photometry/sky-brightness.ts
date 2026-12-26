import { combine, dot, type Vec3 } from '../math/vec3.ts';
import { type Atmosphere, MAGNITUDES_PER_DEPTH } from './atmosphere.ts';
import { behindClouds, type Clouds } from './clouds.ts';
import { NATURAL_SKY, type Skyglow, sampleSky } from './light-pollution.ts';
import { driftAlong, type MoonShadow, sunlightLeft } from './moon-shadow.ts';
import { scatteredLight } from './scattering.ts';
import { magnitudeToIlluminance } from './units.ts';

/**
 * 大气自身在天顶的发光：由自然夜空扣除黄道光（60 S10）与暗星（约 20 S10）得到。
 * 颜色由 Noll 等 2012 表 2、表 3 的谱线与连续谱强度换算：绿线之外，红线与连续谱更强。
 */
const AIRGLOW_LUMINANCE = 1.04e-4;
const AIRGLOW_COLOR: Vec3 = [1.36, 0.955, 0.39];
export const AIRGLOW = AIRGLOW_COLOR.map((c) => c * AIRGLOW_LUMINANCE) as Vec3;

/** 天顶附近银河与黄道光的平均亮度：自然夜空减去气辉 */
export const STARLIGHT = NATURAL_SKY - AIRGLOW_LUMINANCE;

export interface LightSource {
  /** 地平坐标系中的视方向 */
  direction: Vec3;
  magnitude: number;
}

export interface SkyConditions extends Pick<Atmosphere, 'rayleigh' | 'aerosol' | 'particles'> {
  elevationM: number;
  /** 机位处的日光，日食时已经减弱 */
  sun: LightSource;
  moon: LightSource;
  /** 没有日食时为 null */
  moonShadow: MoonShadow | null;
  /** 不计光污染时为 null */
  skyglow: Skyglow | null;
  /** 某方向上极光的平均亮度，cd/m²，已计入消光；没有极光时省略 */
  aurora?: (direction: Vec3) => Vec3;
  /** 不计云时为 null */
  clouds: Clouds | null;
}

/** 日食时，视线上各处的日光与未食时之比 */
function sunlightAlong(view: Vec3, sun: Vec3, shadow: MoonShadow) {
  const drift = driftAlong(view, sun, shadow);
  return (distanceKm: number) =>
    sunlightLeft(shadow, Math.hypot(...combine([1, shadow.offset], [distanceKm, drift])));
}

/** 日光或月光经大气散射后的亮度；shadow 为落在日光中的月影。 */
function scattered(
  direction: Vec3,
  source: LightSource,
  { elevationM, particles }: SkyConditions,
  shadow: MoonShadow | null,
  withoutForward: boolean,
) {
  // 视线低于地平线时按对称处理，隐藏地景后仍可查看未升起的天体
  const mirrored: Vec3 = [direction[0], direction[1], Math.abs(direction[2])];
  const illuminance = shadow ? shadow.illuminance : magnitudeToIlluminance(source.magnitude);
  const path = {
    altitude: elevationM / 1000,
    sinView: mirrored[2],
    sinSource: source.direction[2],
    cosAngle: dot(mirrored, source.direction),
    particles,
    sunlightAt: shadow && sunlightAlong(mirrored, source.direction, shadow),
  };
  return scatteredLight(path, withoutForward).map((value) => value * illuminance);
}

/**
 * 气辉：低空视线穿过更厚的发光层（van Rhijn 效应，层高 90 km），但也受到更多消光；
 * 消光又被其他方向散射来的气辉部分补回。Noll 等 2012 式 23–25。
 */
function airglow(sinAltitude: number, { rayleigh, aerosol }: SkyConditions) {
  const thickness = 1 / Math.sqrt(1 - 0.972 * (1 - sinAltitude * sinAltitude));
  const byRayleigh = 1.669 * Math.log10(thickness) - 0.146;
  const byAerosol = 1.732 * Math.log10(thickness) - 0.318;
  return AIRGLOW.map((luminance, i) => {
    const depth = (byRayleigh * rayleigh[i] + byAerosol * aerosol[i]) / MAGNITUDES_PER_DEPTH;
    return luminance * thickness * Math.exp(-depth * thickness);
  });
}

/**
 * 某方向上天空自身的亮度，cd/m²，线性 RGB：日光与月光的散射、气辉、极光、光污染与云。
 * 晴空部分与 shaders/sky-brightness.glsl 一致，由 atmosphere.gl.test.ts 校验。
 * withoutForward 为真时，不计沙尘在日月四周造成的光晕，供另算这部分光时使用。
 */
export function skyLuminance(
  direction: Vec3,
  conditions: SkyConditions,
  withoutForward = false,
): Vec3 {
  const { sun, moon, moonShadow, skyglow, aurora, clouds } = conditions;
  const bySun = scattered(direction, sun, conditions, moonShadow, withoutForward);
  const byMoon = scattered(direction, moon, conditions, null, withoutForward);
  const byLamps = skyglow ? sampleSky(skyglow.sky, direction) : [0, 0, 0];
  const passed = clouds?.lampsPassed ?? 1;
  const airlight = bySun.map((v, i) => v + byMoon[i] + byLamps[i] * passed) as Vec3;
  const above = aurora ? aurora(direction) : [0, 0, 0];
  const clear = airglow(direction[2], conditions).map((v, i) => v + airlight[i] + above[i]) as Vec3;
  if (!clouds) return clear;
  const beams = [sun, moon].map(({ direction: from, magnitude }) => ({
    direction: from,
    illuminance: magnitudeToIlluminance(magnitude),
  }));
  return behindClouds(clear, direction, airlight, { ...conditions, beams, clouds });
}
