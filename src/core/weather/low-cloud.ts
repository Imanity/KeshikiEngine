import { extinctionOf } from '../photometry/atmosphere.ts';

/**
 * 由预报推断低云有多高。Open-Meteo 的低云量只说明 3 km 以下有多少云，各等压面上的云量
 * 才分得出高低；两者可能来自不同的模式，互相矛盾时不作推断。
 */
export interface LowCloud {
  /** 云底与云顶的海拔，米。上下两个等压面相隔数百米，误差也有这么大 */
  baseM: number;
  topM: number;
  /** 云雾里的衰减系数，1/m */
  extinction: number;
  /** 地面起雾的程度，0–1；为 1 时云雾一直接到地面 */
  fog: number;
}

/** 某个等压面的海拔与云量，0–1 */
export interface CloudLevel {
  heightM: number;
  cover: number;
}

/** 预报格点的地面 */
interface Surface {
  elevationM: number;
  visibilityM: number | null;
  /** 离地 2 m 的相对湿度，0–1 */
  humidity: number | null;
}

/** 层积云与层云的含水量约 0.2 g/m³、云滴半径约 10 µm，由此得消光系数 3w/(2ρr) = 0.03，能见度约 130 m */
export const CLOUD_EXTINCTION = 0.03;
/** 接地的云雾填满一切低处，比陆地上最低的死海还低，米 */
export const LOWEST_M = -500;
/** 低云量所计的高度，米；Open-Meteo 以 3 km 为界，等压面未必正好落在那里 */
const LOW_LIMIT_M = 3500;
/** 云量不到此值时不值得推断 */
export const NEGLIGIBLE_COVER = 0.05;
/** 等压面上最多的云不到低云量的这一比例，便算互相矛盾 */
const AGREEMENT = 0.5;
/** 雾的定义是能见度低于 1 km */
export const FOG_VISIBILITY_M = 1000;
/** 同时要足够潮湿，才不会把霾当成雾 */
export const FOG_HUMIDITY = 0.9;

/** 地面有雾时的衰减系数，1/m；没有雾时为 null */
const fogExtinction = ({ visibilityM, humidity }: Surface) =>
  visibilityM !== null &&
  humidity !== null &&
  visibilityM < FOG_VISIBILITY_M &&
  humidity >= FOG_HUMIDITY
    ? extinctionOf(visibilityM)
    : null;

/** 两个高度之间云量恰为 cover 处 */
const crossing = (a: CloudLevel, b: CloudLevel, cover: number) =>
  a.heightM + ((b.heightM - a.heightM) * (a.cover - cover)) / (a.cover - b.cover);

/**
 * 低云的底与顶；没有低云，或等压面上找不到相应的云时为 null。
 * 由云最多的一面起，上下各到云量减半处为止。地面以下的等压面是外推的，须舍去；
 * 地面本身有没有云由雾判断。
 */
export function inferLowCloud(
  cover: number,
  levels: CloudLevel[],
  surface: Surface,
): LowCloud | null {
  if (cover < NEGLIGIBLE_COVER) return null;
  const fog = fogExtinction(surface);
  const ground = { heightM: surface.elevationM, cover: fog === null ? 0 : cover };
  const column = [
    ground,
    ...levels
      .filter(({ heightM }) => heightM > ground.heightM)
      .sort((a, b) => a.heightM - b.heightM),
  ];
  const agreeing = column.filter(
    (level) => level.heightM < LOW_LIMIT_M && level.cover >= AGREEMENT * cover,
  );
  // 有云的等压面优先；只有地面起雾时，才是一层薄薄的雾
  const peak = agreeing.reduce<CloudLevel | null>(
    (most, level) => (most && most !== ground && most.cover >= level.cover ? most : level),
    null,
  );
  if (!peak) return null;
  const edge = peak.cover / 2;
  const at = column.indexOf(peak);
  const above = column.findIndex((level, i) => i > at && level.cover < edge);
  if (above < 0) return null;
  const topM = crossing(column[above - 1], column[above], edge);
  const below = column.findLastIndex((level, i) => i < at && level.cover < edge);
  if (below < 0) return { baseM: LOWEST_M, topM, extinction: fog ?? CLOUD_EXTINCTION, fog: 1 };
  return {
    baseM: crossing(column[below], column[below + 1], edge),
    topM,
    extinction: CLOUD_EXTINCTION,
    fog: 0,
  };
}

/** 眼睛在低云之下、之中还是之上 */
export function standingOf({ baseM, topM }: LowCloud, elevationM: number) {
  if (elevationM >= topM) return 'above';
  return elevationM > baseM ? 'inside' : 'below';
}
