/** 时间常数，毫秒 */
const ADAPT_MS = 300;
/** 相差不到这么多时视为已经跟上，对数 */
const CLOSE = 0.002;

/**
 * 行走时曝光逐渐跟上：测光的落点一个个跳过雪地与亮窗，直接采用会一下一下地闪。
 * 停下后跟上为止，此后仍由画面唯一决定。
 */
export function createAdaptation() {
  let shown: { exposure: number; at: number } | null = null;
  return (exposure: number, strolling: boolean, now: number) => {
    const behind = shown ? Math.log(shown.exposure / exposure) : 0;
    if (!strolling && Math.abs(behind) < CLOSE) {
      shown = null;
      return { exposure, adapting: false };
    }
    const kept = shown ? behind * Math.exp((shown.at - now) / ADAPT_MS) : 0;
    shown = { exposure: exposure * Math.exp(kept), at: now };
    return { exposure: shown.exposure, adapting: true };
  };
}
