import { expect, it } from 'vitest';
import { cloudShare } from './phase.ts';

const henyeyGreenstein = (cosAngle: number, g: number) =>
  (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * cosAngle) ** 1.5);

/** 对上半球逐点积分 */
function integrated(upward: number, g: number) {
  const [rings, sectors] = [200, 200];
  const across = Math.sqrt(1 - upward ** 2);
  let sum = 0;
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < sectors; j++) {
      const z = (i + 0.5) / rings;
      const azimuth = ((j + 0.5) / sectors) * Math.PI;
      const cosAngle = upward * z + across * Math.sqrt(1 - z * z) * Math.cos(azimuth);
      sum += henyeyGreenstein(cosAngle, g);
    }
  return (sum * 2 * Math.PI) / (rings * sectors);
}

it.each([0.5, 0.76, 0.8])('不对称因子 %f：头顶的云所占的一份与逐点积分相差不到 5%', (g) => {
  for (const upward of [-1, -0.5, -0.2, 0, 0.1, 0.3, 0.5, 0.8, 1])
    expect(Math.abs(cloudShare(upward, g) - integrated(upward, g))).toBeLessThan(0.05);
});

it('平视时一半来自云；抬头时越往前散射越接近云', () => {
  expect(cloudShare(0, 0.8)).toBe(0.5);
  expect(cloudShare(0.5, 0.8)).toBeGreaterThan(cloudShare(0.5, 0.5));
});
