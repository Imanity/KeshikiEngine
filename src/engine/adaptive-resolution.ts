/** 运动时的分辨率，相对屏幕原本的比例 */
const SCALES = [1, 0.75, 0.5];
/** 每次按这么长时间内的帧间隔判断；取中位数，偶尔一次卡顿不影响 */
const WINDOW_MS = 400;
const FEWEST_FRAMES = 5;
/** 低于约 40 fps 时降一级；达到约 54 fps 才考虑升回去 */
const SLOW_MS = 25;
const SMOOTH_MS = 18.5;
/** 降级后帧间隔须缩短到原来的这么多以内，否则瓶颈不在分辨率，例如省电模式限制了帧率 */
const WORTHWHILE = 0.85;
/** 流畅这么久后试着升一级；升了又变慢则逐次加倍 */
const PATIENCE_MS = 4000;

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** 画面运动而跟不上时，逐级降低分辨率。静止的画面不受影响，由调用方按原分辨率绘制。 */
export class AdaptiveResolution {
  private level = 0;
  private intervals: number[] = [];
  /** 刚降级时，降级之前的帧间隔 */
  private before: number | null = null;
  private pointless = false;
  private smoothMs = 0;
  private patienceMs = PATIENCE_MS;
  private raised = false;

  get scale() {
    return SCALES[this.level];
  }

  /** 画布尺寸改变后重新判断 */
  reset() {
    this.level = 0;
    this.intervals = [];
    this.before = null;
    this.pointless = false;
    this.smoothMs = 0;
    this.patienceMs = PATIENCE_MS;
    this.raised = false;
  }

  /** 记入连续运动中的一帧与上一帧的间隔，毫秒 */
  sample(interval: number) {
    this.intervals.push(interval);
    const elapsed = this.intervals.reduce((sum, value) => sum + value, 0);
    if (elapsed < WINDOW_MS || this.intervals.length < FEWEST_FRAMES) return;
    const typical = median(this.intervals);
    this.intervals = [];
    this.judge(typical, elapsed);
  }

  private judge(typical: number, elapsed: number) {
    if (this.before !== null && typical > this.before * WORTHWHILE) {
      this.level--;
      this.pointless = true;
    }
    this.before = null;
    if (this.pointless) return;
    if (typical > SLOW_MS) this.lower(typical);
    else if (typical < SMOOTH_MS && this.level > 0) this.waitToRaise(elapsed);
  }

  private lower(typical: number) {
    this.smoothMs = 0;
    if (this.raised) this.patienceMs *= 2;
    this.raised = false;
    if (this.level === SCALES.length - 1) return;
    this.before = typical;
    this.level++;
  }

  private waitToRaise(elapsed: number) {
    this.smoothMs += elapsed;
    if (this.smoothMs < this.patienceMs) return;
    this.smoothMs = 0;
    this.raised = true;
    this.level--;
  }
}
