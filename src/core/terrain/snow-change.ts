import { fromHalf } from '../math/half-float.ts';
import type { Slopes } from './snow-line.ts';
import { BARE, isSeen, SNOW, type SnowStates } from './snow-survey.ts';

const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

/** 气象数据中某个格点的逐时雪深 */
export interface SnowDepths {
  startMs: number;
  /** 格点的平均海拔，米 */
  groundM: number;
  /** 各整点的雪深，cm */
  depthsCm: number[];
}

// 以下为经验值：十二处雪地一个冬季中，用较早的影像推算较晚的一天，与当天的影像比较后选定，
// 结果见 docs/rendering.md。门槛取 7–15 cm、折减取 0.03–0.05 时差别不大
/** 比格点低的地面雪更薄：每低 1 米少多少，cm */
const THINNER_CM_PER_M = 0.05;
/** 雪深增加这么多，便重新盖住了地面，cm */
const COVERING_CM = 10;
/** 余下的不足这么多，便是化完了，cm */
const GONE_CM = 0.5;
/** 比格点高出这么多的地面更冷，格点处化完不说明那里也化完，米 */
const COLDER_M = 150;

/** Sentinel-2 过境时的平均地方太阳时，时 */
const OVERPASS_HOUR = 10.5;

/** 由 seenOn（1970 年起的天数）那天看清之后，到 untilMs 为止积雪的变化。seenOn 为 0 时，当作原本没有雪 */
export function snowChange(
  { startMs, groundM, depthsCm }: SnowDepths,
  longitude: number,
  untilMs: number,
) {
  const depthAt = (timeMs: number) => {
    const hour = Math.round((timeMs - startMs) / HOUR_MS);
    return depthsCm[Math.min(depthsCm.length - 1, Math.max(0, hour))];
  };
  const overpassMs = (OVERPASS_HOUR - (longitude * 12) / Math.PI) * HOUR_MS;
  const nowCm = depthAt(untilMs);
  return (seenOn: number) => {
    const thenCm = seenOn === 0 ? 0 : depthAt(seenOn * DAY_MS + overpassMs);
    const at = (depthCm: number, elevationM: number) =>
      Math.max(0, depthCm - THINNER_CM_PER_M * Math.max(0, groundM - elevationM));
    return {
      isCovered: (elevationM: number) =>
        at(nowCm, elevationM) - at(thenCm, elevationM) > COVERING_CM,
      // 那天格点处本就没有雪，却看得见雪时，雪深说明不了什么
      isGone: (elevationM: number) =>
        thenCm > GONE_CM && nowCm <= GONE_CM && elevationM < groundM + COLDER_M,
    };
  };
}

/** 雪深只代表格点附近：这个范围以内全部采用，米；到两倍处逐渐不用 */
const NEARBY_M = 24_000;
/** 上述范围只涉及最近的几级地形 */
export const CHANGING_LEVELS = 4;

/**
 * 把各格由看清的那天推到 change 所到的时间：化完的改为没有雪，fallen 为此后重新被盖住的比例，0–255。
 * 没有看清的格子当作 unseenSince 那天看清、没有雪。window 的正中为机位。
 */
export function bringForward(
  { size, spacingM, groundElevationM, heights }: Slopes & { size: number; spacingM: number },
  { ground, seenOn }: SnowStates,
  change: ReturnType<typeof snowChange>,
  unseenSince: number,
) {
  const days = new Map<number, ReturnType<typeof change>>();
  const fallen = new Uint8Array(ground.length);
  const updated = ground.map((state, i) => {
    const distanceM = spacingM * Math.hypot((i % size) - size / 2, Math.floor(i / size) - size / 2);
    const weight = Math.min(1, 2 - distanceM / NEARBY_M);
    if (weight <= 0) return state;
    const day = isSeen(state) ? seenOn[i] : unseenSince;
    let since = days.get(day);
    if (!since) {
      since = change(day);
      days.set(day, since);
    }
    const elevationM = groundElevationM + fromHalf(heights[i]);
    if (state === SNOW) return weight === 1 && since.isGone(elevationM) ? BARE : SNOW;
    if (since.isCovered(elevationM)) fallen[i] = Math.round(255 * weight);
    return state;
  });
  return { ground: updated, fallen };
}
