import { expect, it } from 'vitest';
import type { Vec3 } from '../math/vec3.ts';
import { apparentAltitude, STANDING } from '../terrain/skyline.ts';
import { cloudSeaDistance, cloudTopLuminance } from './cloud-sea.ts';

it('到云顶的距离：由该处的视高度能算回来', () => {
  for (const distanceM of [500, 5000, 40_000]) {
    const altitude = apparentAltitude(3000, 2500, distanceM);
    expect(cloudSeaDistance(500, altitude, STANDING) / distanceM).toBeCloseTo(1, 2);
  }
});

it('高于云海边缘的视线看不到云海', () => {
  expect(cloudSeaDistance(500, 0.01, STANDING)).toBe(Number.POSITIVE_INFINITY);
  expect(cloudSeaDistance(500, -0.001, STANDING)).toBe(Number.POSITIVE_INFINITY);
});

const sunAt = (height: number, lux: number) => ({
  direction: [Math.sqrt(1 - height * height), 0, height] satisfies Vec3,
  illuminance: [lux, lux, lux] satisfies Vec3,
});

it('厚云的反照率约为 0.6：正午的云海两万多 cd/m²，比同样光照下的雪稍暗', () => {
  const [, luminance] = cloudTopLuminance(12, [1e4, 1e4, 1e4], [sunAt(0.8, 1e5)], 0);
  const albedo = (luminance * Math.PI) / (0.8 * 1e5 + 1e4);
  expect(albedo).toBeGreaterThan(0.45);
  expect(albedo).toBeLessThan(0.75);
});

it('日月在地平线以下时照不到云顶，灯光经薄云透上来的更多', () => {
  const dark = cloudTopLuminance(12, [0, 0, 0], [sunAt(-0.2, 1e5)], 0);
  expect(dark).toEqual([0, 0, 0]);
  const [thin, thick] = [4, 30].map((depth) => cloudTopLuminance(depth, [0, 0, 0], [], 1)[1]);
  expect(thin).toBeGreaterThan(2 * thick);
});
