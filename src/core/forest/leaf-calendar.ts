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
