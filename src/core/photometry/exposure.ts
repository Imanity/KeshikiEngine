import { smoothstep } from '../math/smoothstep.ts';
import type { Vec3 } from '../math/vec3.ts';
import { NATURAL_SKY } from './light-pollution.ts';
import { temperatureToLinearRgb } from './star-color.ts';
import { luminanceOf } from './units.ts';

/** 测光亮度与它应当显示成的线性亮度：夜空保持幽暗，白天明亮，中间按对数过渡。 */
const NIGHT = { luminance: NATURAL_SKY, level: 0.04 };
const DAY = { luminance: 4000, level: 0.3 };
/** 肉眼在暗夜中看到的天空比长曝光照片更暗 */
const EYE_NIGHT_LEVEL = 0.012;

/** 测光亮度（cd/m²）→ 曝光系数 */
export function autoExposure(luminance: number, eye = false) {
  const level = eye ? EYE_NIGHT_LEVEL : NIGHT.level;
  const slope = Math.log(DAY.level / level) / Math.log(DAY.luminance / NIGHT.luminance);
  return (level * (luminance / NIGHT.luminance) ** slope) / luminance;
}

/** 画面中占 share 的部分换成 luminance 后的对数平均；rest 为其余部分的平均亮度 */
export const blendLuminance = (rest: number, luminance: number, share: number) =>
  share > 0 ? rest * (luminance / rest) ** share : rest;

/** 天光的照度由这么多到这么多，四周的墙与树逐渐计入测光，lx：民用昏影终与日落时地面的照度 */
const DUSK = [3.4, 400].map(Math.log);
/** 白天的程度，0–1；skylight 为天光在水平面上的照度，lx */
export const dayShare = (skylight: number) => smoothstep(DUSK[0], DUSK[1], Math.log(skylight));

/** 高光处显示成的线性亮度不高于此值，经影调曲线后约为 90% 白，仍看得出起伏 */
const HIGHLIGHT_LEVEL = 1;

/** 画面里明亮的部分 */
export interface Highlight {
  /** cd/m² */
  luminance: number;
  /** 占画面的比例 */
  share: number;
  /** 占到这一比例，就完全以它为准 */
  dominantShare: number;
}

/** 保住高光：画面里有大片受光的雪或成排亮着的窗时降低曝光，相当于相机的「高光重点测光」。 */
export function protectHighlights(
  exposure: number,
  { luminance, share, dominantShare }: Highlight,
) {
  const excess = Math.max(1, (exposure * luminance) / HIGHLIGHT_LEVEL);
  return exposure / excess ** Math.min(1, share / dominantShare);
}

/**
 * 照片的影调曲线：中间灰不变，反差略微加大，颜色也随之更饱和。
 * 人更喜欢反差略高于实景的画面，幂指数约 1.25（Poynton, The Rehabilitation of Gamma）。
 */
export const TONE_CURVE = { contrast: 1.25, middleGray: 0.18 };

export interface CameraSettings {
  iso: number;
  /** 光圈值，例如 2.8 */
  aperture: number;
  shutterS: number;
}

/** 镜头透过率、渐晕与像场角的综合系数，ISO 12232 的取值 */
const LENS_FACTOR = 0.65;

/**
 * 相机参数 → 曝光系数。按 ISO 12232 的标准输出感光度，也是相机厂商标注 ISO 的方式：
 * 像面曝光量为 10/ISO lx·s 时，输出为中间灰。
 */
export const cameraExposure = ({ iso, aperture, shutterS }: CameraSettings) =>
  (TONE_CURVE.middleGray * LENS_FACTOR * shutterS * iso) / (10 * aperture ** 2);

/** 拍风景常用 f/8，远近都清楚；快门慢于 1/250 秒，雪片便拖成线 */
const LANDSCAPE: CameraSettings = { iso: 100, aperture: 8, shutterS: 1 / 250 };

/**
 * 自动曝光的相机为得到 exposure 会选用的参数。够亮时缩短快门；渐暗时先提高感光度，再开大光圈，
 * 都到了 limits 才放慢快门。
 */
export function programFor(exposure: number, limits: CameraSettings): CameraSettings {
  const base: CameraSettings = {
    iso: Math.min(LANDSCAPE.iso, limits.iso),
    aperture: Math.max(LANDSCAPE.aperture, limits.aperture),
    shutterS: Math.min(LANDSCAPE.shutterS, limits.shutterS),
  };
  let lacking = exposure / cameraExposure(base);
  const take = (most: number) => {
    const share = Math.max(1, Math.min(lacking, most));
    lacking /= share;
    return share;
  };
  const iso = base.iso * take(limits.iso / base.iso);
  const aperture = base.aperture / Math.sqrt(take((base.aperture / limits.aperture) ** 2));
  return { iso, aperture, shutterS: Math.min(limits.shutterS, base.shutterS * lacking) };
}

/**
 * 白天按日光白平衡；夜空偏黄红（气辉），天顶约相当于 3900 K，
 * 取稍低的值，使较低处气辉更强的天空也接近中性，与摄影常用的 3400–4000 K 相符。
 */
const DAYLIGHT_K = 5500;
const NIGHT_K = 3700;

/**
 * 自动白平衡的色温：从无月暗夜到 10 cd/m²（日落后不久）按亮度的对数过渡到日光。
 * 满月夜因此约为 4100 K，恰好是月光自身的色温。
 */
export function autoWhiteBalance(luminance: number) {
  const t = Math.min(1, Math.max(0, (Math.log10(luminance) + 3.5) / 4.5));
  return NIGHT_K + t * (DAYLIGHT_K - NIGHT_K);
}

/** 色温 → 各通道增益；日光白平衡下不改变颜色，灰色的亮度始终不变。 */
export function whiteBalanceGains(kelvin: number): Vec3 {
  const [white, daylight] = [kelvin, DAYLIGHT_K].map(temperatureToLinearRgb);
  const gains = white.map((c, i) => daylight[i] / Math.max(0.05, c)) as Vec3;
  const gray = luminanceOf(gains);
  return gains.map((gain) => gain / gray) as Vec3;
}

/** 点测光圈的半径占视场的比例 */
const SPOT_RADIUS = 0.15;
/**
 * 圆面中心距画面中心为「测光圈半径 + 视半径」的这些倍时，完全计入、完全不计入。
 * 过渡须足够宽，否则拖动或播放时日月一闪而过，整幅画面忽明忽暗。
 */
const SPOT_EDGE = { inside: 0.5, outside: 1.5 };
/** 圆面占到测光圈的这一比例，就完全以它为准，避免高光过曝 */
const DOMINANT_AREA = 0.25;

export interface MeteredDisc {
  luminance: number;
  angularRadius: number;
  /** 圆面中心到画面中心的角距离 */
  separation: number;
  /** 测光圈半径占视场的比例；行星很小，须用更小的圈才测得到 */
  spot?: number;
}

/**
 * 自动测光：画面各处亮度的对数平均，再计入画面中央的日月、行星。
 * 广角下日月只占极小面积，几乎不影响曝光；放大到月面时自动压暗，看得清月相。
 */
export function meterLuminance(scene: number[], discs: MeteredDisc[], fov: number) {
  let logLuminance = scene.reduce((sum, value) => sum + Math.log(value), 0) / scene.length;
  for (const { luminance, angularRadius, separation, spot = SPOT_RADIUS } of discs) {
    const radius = fov * spot;
    const area = Math.min(1, (angularRadius / radius) ** 2 / DOMINANT_AREA);
    const distance = separation / (Math.max(radius, fov * SPOT_RADIUS) + angularRadius);
    const { inside, outside } = SPOT_EDGE;
    const coverage = area * (1 - smoothstep(inside, outside, distance));
    logLuminance += coverage * (Math.log(luminance) - logLuminance);
  }
  return Math.exp(logLuminance);
}
