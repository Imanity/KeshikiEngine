/** 平均云量不超过此值视为晴 */
export const CLEAR_COVER = 0.3;
const HOURS = 24;
/** 往年同一天的取样范围：所选时刻前后各一小时 */
const SPREAD = [-1, 0, 1];

/** 各年同一时段的逐时总云量，百分数，均从 UTC 零点开始；缺测为 null */
export type PastCover = (number | null)[][];

/** 往年同期、同一时刻晴朗的比例；没有数据时为 null。hour 为 UTC 小时。 */
export function clearChance(years: PastCover, hour: number) {
  let [clear, total] = [0, 0];
  for (const covers of years)
    for (let day = 0; day * HOURS < covers.length; day++) {
      const samples = SPREAD.map((offset) => covers[day * HOURS + hour + offset]).filter(
        (cover) => cover !== undefined && cover !== null,
      );
      if (samples.length < SPREAD.length) continue;
      total++;
      if (samples.reduce((sum, cover) => sum + cover, 0) / samples.length <= CLEAR_COVER * 100)
        clear++;
    }
  return total === 0 ? null : clear / total;
}
