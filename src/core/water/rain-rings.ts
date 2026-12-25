/** 实测的最小雨量，mm/h */
const LEAST_MEASURED_MM_H = 10;

/**
 * 雨点激起的环形波使水面起伏的坡度方差，两个方向合计。
 * Bliven 等 1993（NASA RP-1322）在水槽中测得高程的方差为 0.0515 √R mm²（R 为 10–210 mm/h），
 * 频谱为对数正态，峰值约 7 Hz；按重力毛细波的频散关系换算为坡度，约 0.0028 √R，见测试。
 * 雨更小时，各个雨点激起的波互不重叠，方差与雨点的个数成正比。
 */
export const ringSlopeVariance = (rainMmH: number) =>
  0.0028 *
  Math.sqrt(Math.max(LEAST_MEASURED_MM_H, rainMmH)) *
  Math.min(1, rainMmH / LEAST_MEASURED_MM_H);
