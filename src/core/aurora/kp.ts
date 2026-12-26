const HOUR_MS = 3_600_000;

/** 实测、估计、三天内的预报，或 27 天展望中一整天的最大值 */
export type KpKind = 'observed' | 'estimated' | 'predicted' | 'outlook';

/** 一段时间内的地磁活动 */
export interface KpSpan {
  startMs: number;
  endMs: number;
  /** 0–9 */
  kp: number;
  kind: KpKind;
}

const KINDS: unknown[] = ['observed', 'estimated', 'predicted'] satisfies KpKind[];
const isKp = (kp: unknown): kp is number => typeof kp === 'number' && kp >= 0 && kp <= 9;

/** NOAA 的 noaa-planetary-k-index-forecast.json：三小时一段，过去约七天与未来约三天，时间为 UTC */
export function parseKpForecast(reply: unknown): KpSpan[] {
  if (!Array.isArray(reply) || reply.length === 0) throw new Error('Kp 预报的格式无法识别');
  return reply.map(({ time_tag: time, kp, observed: kind }) => {
    const startMs = Date.parse(`${time}Z`);
    if (Number.isNaN(startMs) || !isKp(kp) || !KINDS.includes(kind))
      throw new Error('Kp 预报的格式无法识别');
    return { startMs, endMs: startMs + 3 * HOUR_MS, kp, kind };
  });
}

/** NOAA 的 27-day-outlook.txt，每天一行：日期、10.7 cm 射电流量、A 指数、最大的 Kp */
const OUTLOOK_ROW = /^(\d{4} [A-Z][a-z]{2} \d{2})\s+\d+\s+\d+\s+(\d)\s*$/gm;

export function parseKpOutlook(text: string): KpSpan[] {
  const days = [...text.matchAll(OUTLOOK_ROW)].map(([, date, kp]): KpSpan => {
    const startMs = Date.parse(`${date} UTC`);
    return { startMs, endMs: startMs + 24 * HOUR_MS, kp: Number(kp), kind: 'outlook' };
  });
  if (days.length === 0) throw new Error('27 天展望的格式无法识别');
  return days;
}

/** 此刻的地磁活动；spans 中靠前的优先，都没有时为 null */
export const kpAt = (spans: KpSpan[], timeMs: number) =>
  spans.find(({ startMs, endMs }) => startMs <= timeMs && timeMs < endMs) ?? null;

/** 按惯例以三分之一为一级：5−、5、5+ */
export function kpLabel(kp: number) {
  const thirds = Math.round(kp * 3);
  const whole = Math.round(thirds / 3);
  return `${whole}${['−', '', '+'][thirds - 3 * whole + 1]}`;
}
