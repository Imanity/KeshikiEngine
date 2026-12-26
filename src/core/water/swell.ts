import { randomizer } from '../math/random.ts';
import { deepWaterWave, type Wave } from './waves.ts';

const HOUR_MS = 3_600_000;

/** 从远处的风暴传来的涌浪 */
export interface Swell {
  /** 有效波高，米 */
  heightM: number;
  periodS: number;
  /** 传去的方位角 */
  toward: number;
}

/** 逐时的涌浪；没有数据的时刻为 null */
export interface SwellForecast {
  startMs: number;
  hours: (Swell | null)[];
}

type Series = (number | null)[];

/** Open-Meteo 的逐时数据；方向为来向 */
export interface SwellReply {
  hourly: { time: number[] } & Record<(typeof SWELL_FIELDS)[number], Series>;
}
export const SWELL_FIELDS = [
  'swell_wave_height',
  'swell_wave_period',
  'swell_wave_direction',
] as const;

/** 解析海浪预报；处处没有数据时，例如在内河上，为 null */
export function parseSwell({ hourly }: SwellReply): SwellForecast | null {
  const hours = hourly.time.map((_, i) => {
    const [heightM, periodS, from] = SWELL_FIELDS.map((id) => hourly[id][i]);
    if (heightM === null || periodS === null || from === null) return null;
    return { heightM, periodS, toward: ((from + 180) * Math.PI) / 180 };
  });
  return hours.some(Boolean) ? { startMs: hourly.time[0] * 1000, hours } : null;
}

/** 预报取整到这么细：若随时间连续变化，波形会不停地漂移 */
const STEP: Swell = { heightM: 0.1, periodS: 0.5, toward: Math.PI / 18 };
const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** 某一时刻的涌浪，取最近的整点；没有预报时为 null */
export function swellAt({ startMs, hours }: SwellForecast, timeMs: number): Swell | null {
  const swell = hours[Math.round((timeMs - startMs) / HOUR_MS)];
  if (!swell) return null;
  return {
    heightM: roundTo(swell.heightM, STEP.heightM),
    periodS: Math.max(STEP.periodS, roundTo(swell.periodS, STEP.periodS)),
    toward: roundTo(swell.toward, STEP.toward),
  };
}

/** 用几个相近的正弦波叠加成涌浪，时强时弱 */
export const SWELL_COUNT = 6;
/** 各波的频率与方向散开的程度，约数：涌浪传得越远越整齐 */
const SPREAD = { frequency: 0.08, direction: Math.PI / 15 };

/** 坡度相同的一组波；有效波高为水面起伏标准差的 4 倍 */
export function createSwell({ heightM, periodS, toward }: Swell): Wave[] {
  const random = randomizer(2);
  const waves = Array.from({ length: SWELL_COUNT }, (_, i) => {
    const aside = (2 * i) / (SWELL_COUNT - 1) - 1;
    const omega = ((2 * Math.PI) / periodS) * (1 + SPREAD.frequency * aside);
    // 频率与方向错开，免得最长的波总偏向同一边
    const across = 2 * ((i * 0.618034 + 0.5) % 1) - 1;
    return deepWaterWave(omega, toward + SPREAD.direction * across, 2 * Math.PI * random());
  });
  const slope =
    (heightM / 4) * Math.sqrt(2 / waves.reduce((sum, { k }) => sum + Math.hypot(...k) ** -2, 0));
  return waves.map((wave) => ({ ...wave, slope }));
}
