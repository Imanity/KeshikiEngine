import { smoothstep } from '../math/smoothstep.ts';
import { RAD } from '../math/vec3.ts';

/*
 * 落叶树何时没有叶子。起点取哈佛森林（42.54°N，350 m）红槭、红栎、水青冈、黄桦、糖槭 1990–2023 年的平均：
 * 萌芽第 126 天、叶长到七五成第 145 天，取其间；叶落一半第 293 天。O'Keefe 与 VanScoy 2024，HF003。
 * 各地相差多少取 Richardson 等 2019（doi:10.1002/aps3.1228）对落叶阔叶林求得的梯度。
 * 西欧等海洋性气候的地方，叶子的季节比由此推算的长几周。
 */
const REFERENCE = { latitudeDeg: 42.54, elevationM: 350, leafOut: 136, leafFall: 293 };
/** 纬度每增加 1° 推迟几天 */
const PER_DEGREE = { leafOut: 2.65, leafFall: -2.01 };
/** 海拔每升高 1 米推迟几天 */
export const PER_METER = { leafOut: 0.0207, leafFall: -0.0101 };

const DAY_MS = 86_400_000;
const YEAR = 365.25;

/** 海平面上，落叶已有多少天、离长叶还有多少天；在有叶子的季节里，其中一个为负。只用于北半球 */
export function leaflessDays(timeMs: number, latitude: number) {
  const dateAt = (event: 'leafOut' | 'leafFall') =>
    REFERENCE[event] +
    PER_DEGREE[event] * (latitude / RAD - REFERENCE.latitudeDeg) -
    PER_METER[event] * REFERENCE.elevationM;
  const [out, fall] = [dateAt('leafOut'), dateAt('leafFall')];
  const day = (timeMs - Date.UTC(new Date(timeMs).getUTCFullYear(), 0, 0)) / DAY_MS;
  // 以盛夏为界，冬天便不会断成两截
  const since = day < (out + fall) / 2 ? day + YEAR - fall : day - fall;
  return { sinceFall: since, untilOut: out + YEAR - fall - since };
}

/** 长叶与落叶各持续这么多天，前后各半 */
const CHANGING_DAYS = 20;
/** 落叶一半以前，由第几天起开始变黄，到第几天全黄 */
const TURNING_DAYS = [24, 6];

/** 单独一棵树还有多少叶子、其中多少已经变黄，0–1。四周的树林另以当季的影像判断，见 shaders/tree.glsl */
export function leavesAt(timeMs: number, latitude: number, elevationM: number) {
  const { sinceFall, untilOut } = leaflessDays(timeMs, latitude);
  const fallen = sinceFall - PER_METER.leafFall * elevationM;
  const bareDays = Math.min(fallen, untilOut + PER_METER.leafOut * elevationM);
  return {
    share: 1 - smoothstep(-CHANGING_DAYS / 2, CHANGING_DAYS / 2, bareDays),
    turned: bareDays === fallen ? smoothstep(-TURNING_DAYS[0], -TURNING_DAYS[1], fallen) : 0,
  };
}
