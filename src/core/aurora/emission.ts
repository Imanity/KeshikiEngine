import { combine, type Vec3 } from '../math/vec3.ts';
import type { CameraBody } from '../photometry/h-alpha.ts';

/**
 * 极光的光来自哪里、有多亮。强度的单位为千瑞利（kR），按垂直看穿整层计。
 * 数据来源与取舍见 docs/rendering.md「极光」。
 */

/** 绿线、红线，与氮、氧的分子谱带；分子谱带随绿线增减 */
type Emission = 'green' | 'red' | 'molecules';
type Colors = Record<Emission, Vec3>;

/**
 * 每 1 kR 等效的亮度，线性 RGB，cd/m²。由 tools/calibrate-aurora.ts 计算；红线计入 636.4 nm，
 * 分子谱带以同处的绿线为 1 kR 计。窄带合成的红通道只留 Hα，看不到这几种光。
 */
export const AURORA_COLORS: Record<CameraBody | 'eye', Colors> = {
  stock: {
    green: [0, 2.274e-4, 0],
    red: [3.658e-4, 0, 1.3e-5],
    molecules: [1.633e-4, 1.71e-5, 1.151e-4],
  },
  modified: {
    green: [4.09e-5, 2.629e-4, 0],
    red: [3.692e-4, 0, 3.17e-5],
    molecules: [2.085e-4, 1.26e-5, 1.063e-4],
  },
  narrowband: {
    green: [0, 2.629e-4, 0],
    red: [0, 0, 3.17e-5],
    molecules: [0, 1.26e-5, 1.063e-4],
  },
  eye: {
    green: [5.61e-5, 2.528e-4, 0],
    red: [2.672e-4, 0, 0],
    molecules: [1.541e-4, 1.91e-5, 1.258e-4],
  },
};

/** 光随高度的分布：最亮处的高度，与上下两侧减到十分之一处的高度，km */
const LAYERS: Record<Emission, [from: number, peak: number, to: number]> = {
  green: [97, 109, 170],
  // 100 km 以下氧原子发绿光之前就被撞散，只剩分子的光，因此下缘发紫
  molecules: [94, 109, 170],
  red: [170, 250, 400],
};
/** Chapman 分布 e^(1 − z − e^(−z)) 减到十分之一处的 z */
const TENTH = [-1.587, 3.264];

function densityAt(heightKm: number, [from, peak, to]: [number, number, number]) {
  const scale = heightKm < peak ? (from - peak) / TENTH[0] : (to - peak) / TENTH[1];
  const z = (heightKm - peak) / scale;
  return Math.exp(1 - z - Math.exp(-z));
}

/** 沿视线累加时，各层的边界，km；下缘变化急剧，因此由疏到密 */
const LOWEST_KM = 88;
const HIGHEST_KM = 460;
/** 由此处算起，各层的边界成等比数列 */
const ORIGIN_KM = 78;
export const STEPS = 32;
export const EDGES_KM = Array.from(
  { length: STEPS + 1 },
  (_, i) =>
    ORIGIN_KM +
    (LOWEST_KM - ORIGIN_KM) * ((HIGHEST_KM - ORIGIN_KM) / (LOWEST_KM - ORIGIN_KM)) ** (i / STEPS),
);

/** 各层占整层的比例，总和为 1 */
function sharesOf(emission: Emission) {
  const shares = EDGES_KM.slice(1).map((top, i) => {
    const bottom = EDGES_KM[i];
    return (top - bottom) * densityAt((top + bottom) / 2, LAYERS[emission]);
  });
  const total = shares.reduce((sum, share) => sum + share, 0);
  return shares.map((share) => share / total);
}
const SHARES = {
  green: sharesOf('green'),
  red: sharesOf('red'),
  molecules: sharesOf('molecules'),
};

export interface Shades {
  /** 绿线为 1 kR 时各层的亮度，已含分子谱带，cd/m² */
  green: Vec3[];
  /** 红线为 1 kR 时各层的亮度 */
  red: Vec3[];
}

export const shadesOf = ({ green, red, molecules }: Colors): Shades => ({
  green: SHARES.green.map((share, i) => combine([share, green], [SHARES.molecules[i], molecules])),
  red: SHARES.red.map((share) => combine([share, red])),
});

/**
 * 磁午夜的极光带里最亮处的中位强度，kR。Sandford 1968 的实测（转引自《空军地球物理手册》图 12-10）：
 * 取太阳活动高年与低年的几何平均，K 指数 0–6 上以指数拟合，更强时为外推。
 */
export const medianIntensity = (kp: number) => ({
  green: 0.42 * Math.exp(0.54 * kp),
  red: 0.37 * Math.exp(0.29 * kp),
});

/** 由极光带的边界到最亮处的距离，与向赤道、向极两侧的宽度（标准差），地磁纬度，度 */
export const PROFILE = { peak: 4, equatorward: 2.8, poleward: 4.5 };
/** 正午的强度与午夜之比 */
export const NOON = { green: 0.25, red: 0.6 };

/** 某处的平均强度占最亮处的比例；beyond 为边界以内多少度，hourAngle 为离磁午夜的角度，弧度 */
export function meanShare(beyond: number, hourAngle: number) {
  const { peak, equatorward, poleward } = PROFILE;
  const away = (beyond - peak) / (beyond < peak ? equatorward : poleward);
  const band = Math.exp(-0.5 * away * away);
  const night = ((1 + Math.cos(hourAngle)) / 2) ** 2;
  return {
    green: band * (NOON.green + (1 - NOON.green) * night),
    red: band * (NOON.red + (1 - NOON.red) * night),
  };
}
