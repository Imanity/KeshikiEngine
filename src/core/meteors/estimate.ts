/** 估计值本身可能偏离的倍数 */
export const UNCERTAINTY = {
  /** ZHR 每年可差两三成，个人的极限星等常差 0.3 等 */
  eye: 1.4,
  /** 与 Alan Dyer 的六组实拍相比，期望值为实际张数的 0.8–1.6 倍 */
  camera: 1.6,
};

/** 标准正态分布的第 90 百分位 */
const TAIL = 1.28;

/** 多半会落入的范围：先计入估计值的偏差，再计入泊松起伏（各取第 10 与第 90 百分位）。 */
export function likelyRange(expected: number, uncertainty: number): [number, number] {
  const [least, most] = [expected / uncertainty, expected * uncertainty];
  return [
    Math.max(0, Math.floor(least - TAIL * Math.sqrt(least))),
    Math.ceil(most + TAIL * Math.sqrt(most)),
  ];
}
