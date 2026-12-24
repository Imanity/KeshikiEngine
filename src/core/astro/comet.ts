import { Body, HelioVector, MakeTime, ObserverVector } from 'astronomy-engine';
import { rotateInverse } from '../math/mat3.ts';
import { combine, normalize, RAD, type Vec3 } from '../math/vec3.ts';
import { ECLIPTIC } from './ecliptic.ts';
import { toObserver } from './ephemeris.ts';
import type { Site } from './horizontal.ts';
import type { SkyObject } from './sky-object.ts';

/** 高斯引力常数的平方，AU³/日² */
const GM = 0.01720209895 ** 2;
const LIGHT_DAYS_PER_AU = 499.004784 / 86_400;
const KM_PER_AU = 149_597_870.7;
const DAY_MS = 86_400_000;
/** J2000.0 相对 1970 年的天数 */
const J2000_DAYS = 10_957.5;

/** 日心黄道 J2000 密切轨道根数 */
export interface CometElements {
  /** 过近日点时刻，TT，J2000 起的天数 */
  perihelionTime: number;
  perihelionAu: number;
  eccentricity: number;
  /** 近日点幅角、升交点黄经、倾角，弧度 */
  argument: number;
  node: number;
  inclination: number;
  /** 根数的历元，UTC 毫秒；没有给出时为 null */
  epochMs: number | null;
  /** m = H + 5 lg Δ + 2.5 K lg r */
  absoluteMagnitude: number;
  slope: number;
}

export interface Comet extends SkyObject {
  elements: CometElements;
}

/** 某时刻的彗星，向量均为 J2000 赤道坐标，AU */
export interface CometState {
  /** 相对观测者 */
  position: Vec3;
  /** 相对太阳 */
  heliocentric: Vec3;
  /** 日心速度的方向 */
  heading: Vec3;
  magnitude: number;
  /** 彗发的视半径，弧度 */
  comaRadius: number;
}

/** 斯通普夫函数 c₂、c₃；z 接近 0（抛物线）时用级数，避免两数相减丢失精度 */
function stumpff(z: number): [c2: number, c3: number] {
  if (Math.abs(z) < 1e-2)
    return [
      1 / 2 - z / 24 + z ** 2 / 720 - z ** 3 / 40_320,
      1 / 6 - z / 120 + z ** 2 / 5_040 - z ** 3 / 362_880,
    ];
  const s = Math.sqrt(Math.abs(z));
  return z > 0
    ? [(1 - Math.cos(s)) / z, (s - Math.sin(s)) / s ** 3]
    : [(1 - Math.cosh(s)) / z, (Math.sinh(s) - s) / s ** 3];
}

/**
 * 日心黄道坐标，AU。用普适变量求解，椭圆、抛物线、双曲线轨道通用。
 * Curtis《Orbital Mechanics for Engineering Students》3.7 节，起点取近日点。
 */
function heliocentricEcliptic(elements: CometElements, ttDays: number): Vec3 {
  const { perihelionAu: q, eccentricity: e, argument, node, inclination } = elements;
  const alpha = (1 - e) / q; // 半长轴的倒数
  let elapsed = ttDays - elements.perihelionTime;
  if (alpha > 0) {
    const period = (2 * Math.PI) / Math.sqrt(GM * alpha ** 3);
    elapsed -= period * Math.round(elapsed / period);
  }
  const target = Math.sqrt(GM) * elapsed;
  let chi =
    Math.sign(target) * Math.min(Math.abs(target) / q, Math.cbrt((6 * Math.abs(target)) / e));
  let [c2, c3] = [0, 0];
  for (let i = 0; i < 50; i++) {
    [c2, c3] = stumpff(alpha * chi ** 2);
    const step = (q * chi + e * chi ** 3 * c3 - target) / (q + e * chi ** 2 * c2);
    chi -= step;
    if (Math.abs(step) < 1e-11) break;
  }
  [c2, c3] = stumpff(alpha * chi ** 2);
  const x = q - chi ** 2 * c2;
  const y = (elapsed - (chi ** 3 * c3) / Math.sqrt(GM)) * Math.sqrt((GM * (1 + e)) / q);

  const [cw, sw] = [Math.cos(argument), Math.sin(argument)];
  const [cn, sn] = [Math.cos(node), Math.sin(node)];
  const [ci, si] = [Math.cos(inclination), Math.sin(inclination)];
  return combine(
    [x, [cw * cn - sw * sn * ci, cw * sn + sw * cn * ci, sw * si]],
    [y, [-sw * cn - cw * sn * ci, -sw * sn + cw * cn * ci, cw * si]],
  );
}

/**
 * 站心天体测量位置：计入光行时，不计光行差，与同样未计光行差的恒星背景一致。
 * 不计行星摄动，因此离根数历元越远误差越大。
 */
export function cometState(elements: CometElements, timeMs: number, site: Site | null): CometState {
  const time = MakeTime(new Date(timeMs));
  const earth = HelioVector(Body.Earth, time);
  const onEarth = site ? ObserverVector(time, toObserver(site), false) : { x: 0, y: 0, z: 0 };
  const observer: Vec3 = [earth.x + onEarth.x, earth.y + onEarth.y, earth.z + onEarth.z];
  const at = (ttDays: number) => rotateInverse(ECLIPTIC, heliocentricEcliptic(elements, ttDays));

  let heliocentric = at(time.tt);
  let position = combine([1, heliocentric], [-1, observer]);
  for (let i = 0; i < 2; i++) {
    heliocentric = at(time.tt - Math.hypot(...position) * LIGHT_DAYS_PER_AU);
    position = combine([1, heliocentric], [-1, observer]);
  }
  const [r, delta] = [Math.hypot(...heliocentric), Math.hypot(...position)];
  return {
    comaRadius: cometSize(elements, r).comaAu / 2 / delta,
    position,
    heliocentric,
    heading: normalize(combine([1, at(time.tt)], [-1, at(time.tt - 1)])),
    magnitude:
      elements.absoluteMagnitude + 5 * Math.log10(delta) + 2.5 * elements.slope * Math.log10(r),
  };
}

/**
 * 彗发直径与彗尾长度的经验公式，AU。Andreas Kammerer 由目视观测归纳，
 * 见 https://www.projectpluto.com/update7b.htm ，误差约 30%，个别彗星相差更多。
 */
export function cometSize({ absoluteMagnitude, slope }: CometElements, heliocentricAu: number) {
  const m = absoluteMagnitude + 2.5 * slope * Math.log10(heliocentricAu);
  const fade = (a: number, b: number) =>
    (1 - 10 ** (-a * heliocentricAu)) * (1 - 10 ** (-b * heliocentricAu));
  return {
    comaAu: (1e3 * 10 ** (-0.0033 * m ** 2 - 0.07 * m + 3.25) * fade(2, 1)) / KM_PER_AU,
    tailAu: (1e6 * 10 ** (-0.0075 * m ** 2 - 0.19 * m + 2.1) * fade(4, 2)) / KM_PER_AU,
  };
}

/**
 * MPC 的 CometEls.txt，固定列宽，
 * 格式见 https://www.minorplanetcenter.net/iau/info/CometOrbitFormat.html 。
 * 没有绝对星等的彗星无法估计亮度，已分裂的碎块沿用母体的星等而明显偏亮，均不收录。
 */
export function parseComets(text: string): Comet[] {
  return text.split('\n').flatMap((line) => {
    const field = (from: number, to: number) => line.slice(from - 1, to).trim();
    const number = (from: number, to: number) =>
      field(from, to) === '' ? Number.NaN : Number(field(from, to));
    const [year, month, day] = [number(15, 18), number(20, 21), number(23, 29)];
    const elements: CometElements = {
      perihelionTime: Date.UTC(year, month - 1, 1) / DAY_MS + day - 1 - J2000_DAYS,
      perihelionAu: number(31, 39),
      eccentricity: number(42, 49),
      argument: number(52, 59) * RAD,
      node: number(62, 69) * RAD,
      inclination: number(72, 79) * RAD,
      epochMs: field(82, 89) ? Date.UTC(number(82, 85), number(86, 87) - 1, number(88, 89)) : null,
      absoluteMagnitude: number(92, 95),
      slope: number(97, 100),
    };
    const { epochMs: _, ...required } = elements;
    const isFragment = /[a-z]/.test(line.charAt(11));
    if (isFragment || Object.values(required).some(Number.isNaN)) return [];
    return [cometOf(field(103, 158), elements)];
  });
}

/** 应用可以采用自己的根数与亮度 */
export const cometOf = (name: string, elements: CometElements): Comet => ({
  names: [name],
  kind: '彗星',
  magnitude: null,
  size: null,
  fov: 4 * RAD,
  elements,
  sight: (timeMs, site) => {
    const { position, magnitude, comaRadius } = cometState(elements, timeMs, site);
    return {
      direction: normalize(position),
      magnitude,
      distanceAu: Math.hypot(...position),
      angularRadius: comaRadius,
    };
  },
});
