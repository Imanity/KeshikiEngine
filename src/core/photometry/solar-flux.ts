/** 某个月太阳在 10.7 cm 处的射电流量的平均值，太阳活动的指标 */
export interface MonthlyFlux {
  /** 月中，UTC 毫秒 */
  timeMs: number;
  sfu: number;
  /** NOAA 的预测；否则为实测 */
  predicted: boolean;
}

/** 太阳射电流量，由早到晚 */
export type SolarFlux = MonthlyFlux[];

interface ObservedMonth {
  'time-tag': string;
  'f10.7': number;
}
interface PredictedMonth {
  'time-tag': string;
  'predicted_f10.7': number;
}

function middleOf(month: string) {
  const [year, index] = month.split('-').map(Number);
  return (Date.UTC(year, index - 1) + Date.UTC(year, index)) / 2;
}

/** 合并 NOAA 的实测与预测；预测的头几个月往往已有实测。早年没有流量的月份记为 −1 */
export function parseSolarFlux(observed: ObservedMonth[], predicted: PredictedMonth[]): SolarFlux {
  const past = observed
    .filter((month) => month['f10.7'] > 0)
    .map((month) => ({
      timeMs: middleOf(month['time-tag']),
      sfu: month['f10.7'],
      predicted: false,
    }));
  const latestMs = past.at(-1)?.timeMs ?? Number.NEGATIVE_INFINITY;
  const coming = predicted
    .map((month) => ({
      timeMs: middleOf(month['time-tag']),
      sfu: month['predicted_f10.7'],
      predicted: true,
    }))
    .filter(({ timeMs }) => timeMs > latestMs);
  return [...past, ...coming];
}

/** 某一时刻的射电流量，逐月之间线性插值；超出数据的范围时为 null */
export function solarFluxAt(months: SolarFlux, timeMs: number) {
  const next = months.findIndex((month) => month.timeMs > timeMs);
  if (next <= 0) return null;
  const [from, to] = [months[next - 1], months[next]];
  const t = (timeMs - from.timeMs) / (to.timeMs - from.timeMs);
  return { sfu: from.sfu + (to.sfu - from.sfu) * t, predicted: to.predicted };
}
