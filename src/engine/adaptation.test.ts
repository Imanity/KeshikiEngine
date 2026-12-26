import { expect, it } from 'vitest';
import { createAdaptation } from './adaptation.ts';

it('不在行走时直接采用', () => {
  const adapt = createAdaptation();
  expect(adapt(1, false, 0)).toEqual({ exposure: 1, adapting: false });
  expect(adapt(4, false, 16)).toEqual({ exposure: 4, adapting: false });
});

it('行走时逐渐跟上，停下后跟上为止', () => {
  const adapt = createAdaptation();
  expect(adapt(1, true, 0).exposure).toBe(1);
  expect(adapt(2, true, 16).exposure).toBeLessThan(1.05);
  // 停下时还没有跟上
  expect(adapt(2, false, 32).exposure).toBeLessThan(1.1);
  let last = adapt(2, false, 300);
  for (let now = 400; now < 4000; now += 100) {
    const next = adapt(2, false, now);
    expect(next.exposure).toBeGreaterThanOrEqual(last.exposure);
    last = next;
  }
  expect(last).toEqual({ exposure: 2, adapting: false });
});
