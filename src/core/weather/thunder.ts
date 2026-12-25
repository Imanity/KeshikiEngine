const HOUR_MS = 3_600_000;

/** WMO 天气代码中的雷暴；后两项伴有冰雹 */
const THUNDER_CODES = [95, 96, 99];
/** 相隔不到这么久的合为一段：预报的时刻本就可差两三个小时 */
const JOINED_MS = 3 * HOUR_MS;
/** 提前这么久提示 */
const AHEAD_MS = 12 * HOUR_MS;

export type Span = [fromMs: number, toMs: number];

/** 预报有雷暴的时段。天气代码说明的是此前一小时，codes 自 startMs 起每小时一个 */
export function thunderSpans(startMs: number, codes: (number | null)[]): Span[] {
  const spans: Span[] = [];
  codes.forEach((code, i) => {
    if (code === null || !THUNDER_CODES.includes(code)) return;
    const endMs = startMs + i * HOUR_MS;
    const last = spans.at(-1);
    if (last && endMs - HOUR_MS - last[1] < JOINED_MS) last[1] = endMs;
    else spans.push([endMs - HOUR_MS, endMs]);
  });
  return spans;
}

/** 正在进行，或即将到来的雷暴；没有时为 null */
export const thunderNear = (spans: Span[], timeMs: number) =>
  spans.find(([from, to]) => to > timeMs && from <= timeMs + AHEAD_MS) ?? null;
