import { describe, expect, it } from 'vitest';
import { AdaptiveResolution } from './adaptive-resolution.ts';

/** 以给定的帧间隔（可随分辨率变化）连续绘制一段时间 */
function run(resolution: AdaptiveResolution, ms: number, interval: (scale: number) => number) {
  const scales = [resolution.scale];
  for (let elapsed = 0; elapsed < ms; ) {
    const step = interval(resolution.scale);
    resolution.sample(step);
    elapsed += step;
    if (resolution.scale !== scales.at(-1)) scales.push(resolution.scale);
  }
  return scales;
}

/** 固定开销加上正比于像素数的开销 */
const gpu = (fixed: number, perScreen: number) => (scale: number) => fixed + perScreen * scale ** 2;

describe('运动时的分辨率', () => {
  it('跟得上时保持原分辨率', () => {
    expect(run(new AdaptiveResolution(), 10_000, () => 16.7)).toEqual([1]);
    expect(run(new AdaptiveResolution(), 10_000, gpu(5, 15))).toEqual([1]);
  });

  it('跟不上时逐级降低，降到够用为止', () => {
    expect(run(new AdaptiveResolution(), 3000, gpu(4, 30))).toEqual([1, 0.75]);
    expect(run(new AdaptiveResolution(), 3000, gpu(4, 70))).toEqual([1, 0.75, 0.5]);
  });

  it('偶尔卡顿不降级', () => {
    let frame = 0;
    expect(run(new AdaptiveResolution(), 5000, () => (++frame % 10 ? 16.7 : 120))).toEqual([1]);
  });

  it('降低分辨率没有变快时恢复，不再尝试', () => {
    expect(run(new AdaptiveResolution(), 10_000, () => 33.3)).toEqual([1, 0.75, 1]);
  });

  it('负担减轻后升回去；仍然跟不上时，越来越少尝试', () => {
    const resolution = new AdaptiveResolution();
    run(resolution, 2000, gpu(4, 30));
    expect(run(resolution, 6000, () => 10)).toEqual([0.75, 1]);

    resolution.reset();
    const heavy = (scale: number) => (scale === 1 ? 40 : 12);
    const changes = run(resolution, 60_000, heavy).length;
    expect(changes).toBeGreaterThan(4);
    expect(changes).toBeLessThan(12);
  });
});
