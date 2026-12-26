import type { Vec3 } from '../math/vec3.ts';
import {
  AEROSOL_SCALE_HEIGHT_M,
  MAGNITUDES_PER_DEPTH,
  type Particles,
  RAYLEIGH_SCALE_HEIGHT_M,
  SEA_LEVEL_EXTINCTION,
  STANDARD_PARTICLES,
} from './atmosphere.ts';
import { LIGHT_FROM_OUTSIDE } from './moon-shadow.ts';
import { buildTable, sample, sampleAll, type Table } from './table.ts';

/** 球形大气中的光线传输，长度单位 km。原理见 scattering.ts。 */
export const EARTH = 6371;
export const TOP = 100;
const RAYLEIGH_SCALE = RAYLEIGH_SCALE_HEIGHT_M / 1000;
const AEROSOL_SCALE = AEROSOL_SCALE_HEIGHT_M / 1000;
/** 臭氧近似为三角形分布，Bruneton 2017 */
const OZONE_CENTER = 25;
const OZONE_HALF_WIDTH = 15;
const GROUND_ALBEDO = 0.15;
const SUN_RADIUS = 0.00465;

const perKm = (extinction: Vec3, scale: number) =>
  extinction.map((k) => k / MAGNITUDES_PER_DEPTH / scale) as Vec3;

/** 介质参数，着色器使用同一份 */
export const MEDIUM = {
  EARTH,
  TOP,
  RAYLEIGH_SCALE,
  AEROSOL_SCALE,
  OZONE_CENTER,
  OZONE_HALF_WIDTH,
  SUN_RADIUS,
  /** 海平面处的系数，1/km；臭氧为峰值处 */
  RAYLEIGH: perKm(SEA_LEVEL_EXTINCTION.rayleigh, RAYLEIGH_SCALE),
  AEROSOL: perKm(SEA_LEVEL_EXTINCTION.aerosol, AEROSOL_SCALE),
  OZONE: perKm(SEA_LEVEL_EXTINCTION.ozone, OZONE_HALF_WIDTH),
  LIGHT_FROM_OUTSIDE,
};

function densities(altitude: number) {
  return {
    rayleigh: Math.exp(-altitude / RAYLEIGH_SCALE),
    aerosol: Math.exp(-altitude / AEROSOL_SCALE),
    ozone: Math.max(0, 1 - Math.abs(altitude - OZONE_CENTER) / OZONE_HALF_WIDTH),
  };
}

/** 沿仰角正弦为 mu 的方向前进 s 后，到地心的距离 */
const radiusAlong = (r: number, mu: number, s: number) => Math.sqrt(r * r + s * s + 2 * r * s * mu);

const distanceToTop = (r: number, mu: number) =>
  -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + (EARTH + TOP) ** 2));

const HORIZON_REACH = Math.sqrt((EARTH + TOP) ** 2 - EARTH ** 2);
const DEPTH_STEPS = 60;

/**
 * 某处到大气顶的透过率；只存不触地的方向，参数化取自 Bruneton & Neyret 2008。
 * 第四通道为途经的气溶胶量（折合海平面密度的千米数），据此换算其他浓度下的透过率。
 */
export const TRANSMITTANCE: Table = buildTable(128, 32, (u, v) => {
  const rho = v * HORIZON_REACH;
  const r = Math.hypot(rho, EARTH);
  const near = EARTH + TOP - r;
  const length = near + u * (rho + HORIZON_REACH - near);
  const mu = length ? (HORIZON_REACH ** 2 - rho ** 2 - length ** 2) / (2 * r * length) : 1;
  const depth: Vec3 = [0, 0, 0];
  let haze = 0;
  for (let i = 0; i < DEPTH_STEPS; i++) {
    const s = ((i + 0.5) / DEPTH_STEPS) * length;
    const { rayleigh, aerosol, ozone } = densities(radiusAlong(r, Math.min(1, mu), s) - EARTH);
    haze += (aerosol * length) / DEPTH_STEPS;
    for (let c = 0; c < 3; c++)
      depth[c] +=
        ((MEDIUM.RAYLEIGH[c] * rayleigh + MEDIUM.AEROSOL[c] * aerosol + MEDIUM.OZONE[c] * ozone) *
          length) /
        DEPTH_STEPS;
  }
  return [...depth.map((d) => Math.exp(-d)), haze];
});

/** 直射光到达某处的比例；光源沉入地平线时，按视圆面平滑消失。 */
export function directLight(r: number, muSource: number, { dimming }: Particles): Vec3 {
  const rho = Math.sqrt(Math.max(0, r * r - EARTH * EARTH));
  const visible = Math.min(1, ((muSource + rho / r) * r) / (2 * EARTH * SUN_RADIUS) + 0.5);
  if (visible <= 0) return [0, 0, 0];
  const near = EARTH + TOP - r;
  const u = (distanceToTop(r, muSource) - near) / (rho + HORIZON_REACH - near);
  const share = visible * visible * (3 - 2 * visible);
  const [red, green, blue, haze] = sampleAll(TRANSMITTANCE, u, rho / HORIZON_REACH);
  return [red, green, blue].map(
    (t, c) => t * share * Math.exp((1 - dimming[c]) * MEDIUM.AEROSOL[c] * haze),
  ) as Vec3;
}

/** 多次散射表覆盖的最低光源高度；更低时散射光可以忽略 */
const LOWEST_SOURCE = -24;
export const LOWEST_ROOT = -Math.sqrt(-LOWEST_SOURCE / 90);

/** 多次散射表的横轴取光源高度的平方根，地平线附近更密 */
function sourceToU(mu: number) {
  const degrees = (Math.asin(Math.max(-1, Math.min(1, mu))) * 180) / Math.PI;
  const root = Math.sign(degrees) * Math.sqrt(Math.abs(degrees) / 90);
  return (root - LOWEST_ROOT) / (1 - LOWEST_ROOT);
}

/** 横轴的逆变换，返回光源高度的正弦 */
export function uToSource(u: number) {
  const root = LOWEST_ROOT + u * (1 - LOWEST_ROOT);
  return Math.sin((Math.sign(root) * root * root * Math.PI) / 2);
}

/** 表中存自然对数：数值跨越十余个数量级，对数插值才准确 */
const multipleAt = (table: Table, r: number, muSource: number) =>
  sample(table, sourceToU(muSource), Math.sqrt(Math.max(0, r - EARTH) / TOP)).map(Math.exp) as Vec3;

export interface LightPath {
  /** 起点海拔，km */
  altitude: number;
  /** 视线与光源的高度正弦，以及两者夹角的余弦 */
  sinView: number;
  sinSource: number;
  cosAngle: number;
  /** 省略时为标准大气 */
  particles?: Particles;
  /** 日食时，沿视线前进若干千米处的日光与未食时之比 */
  sunlightAt?: ((distanceKm: number) => number) | null;
}

export interface Scattered {
  /** 瑞利散射（含相函数）与多次散射 */
  smooth: Vec3;
  /** 气溶胶的第一次散射，尚未乘相函数：它在光源附近极陡，须逐像素计算 */
  aerosol: Vec3;
}

export const rayleighPhase = (cosAngle: number) => (3 / (16 * Math.PI)) * (1 + cosAngle * cosAngle);

/**
 * 沿视线累加散射光，光源照度取 1。
 * multiple 为多次散射表；withDirect 为假时只计它，供逐次求解使用。
 */
export function scatterAlong(
  path: LightPath,
  multiple: Table | null,
  steps: number,
  withDirect = true,
): Scattered {
  const { altitude, sinView, sinSource, cosAngle, sunlightAt } = path;
  const { particles = STANDARD_PARTICLES } = path;
  const r = EARTH + altitude;
  const discriminant = r * r * (sinView * sinView - 1) + EARTH * EARTH;
  const hitsGround = sinView < 0 && discriminant >= 0;
  const length = hitsGround ? -r * sinView - Math.sqrt(discriminant) : distanceToTop(r, sinView);
  const phase = rayleighPhase(cosAngle);
  const smooth: Vec3 = [0, 0, 0];
  const aerosol: Vec3 = [0, 0, 0];
  const through: Vec3 = [1, 1, 1];
  let start = 0;
  for (let i = 1; i <= steps; i++) {
    // 步长向空气稠密的一端加密
    const t = i / steps;
    const end = length * (hitsGround ? 1 - (1 - t) ** 2 : t * t);
    const [s, ds] = [(start + end) / 2, end - start];
    start = end;
    const radius = radiusAlong(r, sinView, s);
    const muSource = (r * sinSource + s * cosAngle) / radius;
    const density = densities(radius - EARTH);
    const sunlight = withDirect ? directLight(radius, muSource, particles) : [0, 0, 0];
    const diffuse = multiple ? multipleAt(multiple, radius, muSource) : [0, 0, 0];
    const direct = sunlightAt?.(s) ?? 1;
    // 影外经多次散射照进来的光来自四面八方，不会在太阳周围形成光环，因此不计入气溶胶
    const reaching = direct + (1 - direct) * LIGHT_FROM_OUTSIDE;
    for (let c = 0; c < 3; c++) {
      const byRayleigh = MEDIUM.RAYLEIGH[c] * density.rayleigh;
      const standard = MEDIUM.AEROSOL[c] * density.aerosol;
      const extinction =
        byRayleigh + standard * particles.dimming[c] + MEDIUM.OZONE[c] * density.ozone;
      const passed = Math.exp(-extinction * ds);
      // 段内源强视为常数，解析积分
      const weight = through[c] * (extinction > 1e-9 ? (1 - passed) / extinction : ds);
      smooth[c] +=
        weight *
        reaching *
        (sunlight[c] * byRayleigh * phase +
          diffuse[c] * (byRayleigh + standard * particles.diffusing[c]));
      aerosol[c] += weight * direct * sunlight[c] * standard * particles.scattering[c];
      through[c] *= passed;
    }
  }
  if (hitsGround) {
    const muSource = (r * sinSource + length * cosAngle) / EARTH;
    const sunlight = withDirect ? directLight(EARTH, muSource, particles) : [0, 0, 0];
    const diffuse = multiple ? multipleAt(multiple, EARTH, muSource) : [0, 0, 0];
    for (let c = 0; c < 3; c++)
      smooth[c] +=
        through[c] * GROUND_ALBEDO * ((sunlight[c] * Math.max(0, muSource)) / Math.PI + diffuse[c]);
  }
  return { smooth, aerosol };
}
