import { describe, expect, it } from 'vitest';
import { angleBetween, combine, fromLonLat, RAD } from '../math/vec3.ts';
import { circleAround, HALO_RADIUS, haloSource, isBowUp, RAINBOW } from './sky-arcs.ts';

it('虹与晕的角度与公认的数值相符', () => {
  // 维基百科 Rainbow：红光 42.4°；水滴的偏转 137.6° 与 139.4°
  expect(RAINBOW.red / RAD).toBeCloseTo(42.4, 1);
  expect(RAINBOW.violet / RAD).toBeCloseTo(40.6, 0);
  // 维基百科 22° halo：红光 21.54°
  expect(HALO_RADIUS / RAD).toBeCloseTo(21.54, 2);
});

it('太阳升起后、高于 42° 之前才有虹；日月都升起时只看日晕', () => {
  expect([-1, 1, 42, 43].map((altitude) => isBowUp(altitude * RAD))).toEqual([
    false,
    true,
    true,
    false,
  ]);
  expect(haloSource(0.1, 0.5)).toBe('Sun');
  expect(haloSource(-0.1, 0.5)).toBe('Moon');
  expect(haloSource(-0.1, -0.5)).toBeNull();
});

describe('一圈', () => {
  const center = fromLonLat(1, 0.3);
  const circle = circleAround(center, RAINBOW.red);

  it('处处与中心相距同样的角度，首尾相接', () => {
    for (const point of circle) {
      expect(angleBetween(point, center)).toBeCloseTo(RAINBOW.red, 10);
      expect(Math.hypot(...point)).toBeCloseTo(1, 10);
    }
    expect(angleBetween(circle[0], circle[circle.length - 1])).toBeCloseTo(0, 6);
  });

  it('由最低处开始，正中为最高处，因此地平线以上的部分总是连续的', () => {
    const heights = circle.map(([, , z]) => z);
    const middle = (circle.length - 1) / 2;
    expect(Math.min(...heights)).toBe(heights[0]);
    expect(Math.max(...heights)).toBe(heights[middle]);
    expect(Math.asin(heights[middle])).toBeCloseTo(0.3 + RAINBOW.red, 10);
  });

  it('太阳高 20° 时，虹最高处高 22.4°；高于 42.4° 时整圈在地平线以下', () => {
    const top = (sunAltitude: number) => {
      const sun = fromLonLat(2, sunAltitude * RAD);
      const bow = circleAround(combine([-1, sun]), RAINBOW.red);
      return Math.asin(Math.max(...bow.map(([, , z]) => z))) / RAD;
    };
    expect(top(20)).toBeCloseTo(22.4, 1);
    expect(top(43)).toBeLessThan(0);
  });

  it('天体正在天顶时仍有定义', () => {
    for (const point of circleAround([0, 0, 1], HALO_RADIUS))
      expect(Math.asin(point[2])).toBeCloseTo(Math.PI / 2 - HALO_RADIUS, 10);
  });
});
