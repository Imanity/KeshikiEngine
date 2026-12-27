import { smoothstep } from '../math/smoothstep.ts';
import { RAD, type Vec3 } from '../math/vec3.ts';
import { temperatureToLinearRgb } from '../photometry/star-color.ts';
import { tintOf } from '../photometry/units.ts';

/**
 * 亮着灯的窗的平均亮度，cd/m²。
 * 住宅取 CIE x051:2025 中 Novak 等对捷克住宅区的实测；
 * 办公室按桌面照度 500 lx、室内各面平均反照率约一半、玻璃透过七成估计。
 */
export const HOME_WINDOW = 6;
export const OFFICE_WINDOW = 25;

/** 灯光的颜色，亮度为 1 */
export const WARM_LAMP: Vec3 = temperatureToLinearRgb(2900);
export const COOL_LAMP: Vec3 = temperatureToLinearRgb(4500);
/** 航空障碍灯，波长约 630 nm，已超出 sRGB 的范围，取其中最接近的 */
export const RED_LAMP: Vec3 = tintOf([1, 0.02, 0.01]);

/** 亮灯的比例随当地时间的变化：[时, 住宅, 办公楼]。没有可引用的统计，是示意 */
const HOURS: [hour: number, homes: number, offices: number][] = [
  [0, 0.16, 0.08],
  [2, 0.05, 0.05],
  [5, 0.05, 0.05],
  [7, 0.25, 0.15],
  [9, 0.15, 0.6],
  [17, 0.2, 0.65],
  [19, 0.45, 0.45],
  [21, 0.5, 0.22],
  [22.5, 0.35, 0.12],
  [24, 0.16, 0.08],
];

/** 此刻亮着灯的窗所占的比例；hour 为当地时间，0–24 */
export function litShares(hour: number): [homes: number, offices: number] {
  const next = Math.max(
    1,
    HOURS.findIndex(([end]) => hour <= end),
  );
  const [[from, ...before], [to, ...after]] = [HOURS[next - 1], HOURS[next]];
  const t = (hour - from) / (to - from);
  return before.map((share, i) => share + t * (after[i] - share)) as [number, number];
}

/**
 * 地标的夜间照明是否亮着：日落点亮，午夜熄灭。东京塔与晴空塔公布的时间都到 24 点，
 * 帝国大厦到凌晨两点；没有逐座登记，是示意。hour 为当地时间，sunAltitude 为太阳的高度角
 */
export const isFloodlit = (hour: number, sunAltitude: number) => sunAltitude < 0 && hour >= 12;

/** 地标的两类灯是否亮着，0 或 1：午夜熄灭的夜间照明，与灯塔那样日落到日出彻夜亮着的 */
export const landmarkLampsLit = (
  hour: number,
  sunAltitude: number,
): [floodlit: number, allNight: number] => [
  Number(isFloodlit(hour, sunAltitude)),
  Number(sunAltitude < 0),
];

/** 路灯与障碍灯由光敏开关点亮，各处先后不一：由太阳的高度角得到亮着的比例，0–1 */
export const streetLampsLit = (sunAltitude: number) =>
  1 - smoothstep(-4 * RAD, -1 * RAD, sunAltitude);

/** 以灯光为主的夜景按此亮度测光，cd/m²：约合 EV100 2，即 ISO 100、f/8、15 秒，拍夜景常用的曝光 */
export const NIGHT_VIEW = 3;

/** 窗占墙面的比例，约数：幕墙与普通外墙，与 shaders/building.frag.glsl 相符 */
const GLASS_SHARE = { curtain: 0.77, windows: 0.28 };

/** 一面外墙中亮着的窗：占墙面的比例，与亮度 cd/m² */
export function litGlass(hour: number, curtain: boolean) {
  const [homes, offices] = litShares(hour);
  return curtain
    ? { share: GLASS_SHARE.curtain * offices, luminance: OFFICE_WINDOW }
    : { share: GLASS_SHARE.windows * homes, luminance: HOME_WINDOW };
}

/**
 * 市区地面上各种灯光的平均照度，lx，按当地的人工天顶亮度（cd/m²）推算，是示意。
 * 大城市中心的天顶约 0.05 cd/m²，道路照明多为 10–30 lx，摊到街区与院落约 5 lx；
 * 天空的亮度大致与灯光的总量成正比，小镇的灯光便相应地弱。
 */
export const streetLight = (artificialZenith: number) => 100 * artificialZenith;

/** 天空亮到这一范围时看不到多少星星，cd/m²；约合 SQM 19.3 与 16.8 */
const WASHED_OUT = [0.002, 0.02];
/** 画面以市区为主时改用这一范围：拍的是夜景，天空不必那么亮就按灯光曝光。约合 SQM 20.5 与 19.1 */
const WASHED_OUT_OVER_TOWN = [0.0007, 0.0025];

/**
 * 星空在多大程度上已被天光淹没，0–1；sky 为天空的亮度。看得见星空时按星空曝光，
 * 同实际拍摄一样，任由窗灯过曝，也不因云暗而提亮；淹没以后才顾及窗灯与云。
 * town 为画面以市区为主的程度，0–1。
 */
export function starsWashedOut(sky: number, town = 0) {
  const [from, to] = WASHED_OUT.map(
    (value, i) => (1 - town) * Math.log(value) + town * Math.log(WASHED_OUT_OVER_TOWN[i]),
  );
  return smoothstep(from, to, Math.log(sky));
}
