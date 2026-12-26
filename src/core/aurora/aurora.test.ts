import { describe, expect, it } from 'vitest';
import { fromHorizontal } from '../astro/horizontal.ts';
import { combine, RAD, type Vec3 } from '../math/vec3.ts';
import { luminanceOf } from '../photometry/units.ts';
import { auroraAt, auroraGlow, meanIntensity } from './aurora.ts';
import { AURORA_COLORS, EDGES_KM, medianIntensity, shadesOf } from './emission.ts';

const at = (latitude: number, longitude: number) => ({
  latitude: latitude * RAD,
  longitude: longitude * RAD,
});
const NIGHT = Date.UTC(2026, 11, 10, 22);
const sum = (parts: Vec3[]) => parts.reduce((total, part) => combine([1, total], [1, part]));

describe('光的颜色与强度', () => {
  it('1 kR 的绿光约与暗夜的天空（21.8 等/平方角秒，1.7×10⁻⁴ cd/m²）一样亮', () => {
    const ratio = luminanceOf(AURORA_COLORS.eye.green) / 1.71e-4;
    expect(ratio).toBeGreaterThan(1);
    expect(ratio).toBeLessThan(1.3);
    // 再强一级为 10 kR，加上天空本身，约为 11 倍以上
    expect(1 + 10 * ratio).toBeGreaterThan(11);
  });

  it('各层相加等于整层，越往上越红', () => {
    const { green, red, molecules } = AURORA_COLORS.eye;
    const shades = shadesOf(AURORA_COLORS.eye);
    const near = (light: Vec3) => light.map((channel) => expect.closeTo(channel, 12));
    expect(sum(shades.green)).toEqual(near(combine([1, green], [1, molecules])));
    expect(sum(shades.red)).toEqual(near(red));
    const brightest = (layers: Vec3[]) => {
      const density = layers.map(
        (light, i) => luminanceOf(light) / (EDGES_KM[i + 1] - EDGES_KM[i]),
      );
      return EDGES_KM[density.indexOf(Math.max(...density))];
    };
    expect(Math.abs(brightest(shades.green) - 107)).toBeLessThan(8);
    expect(Math.abs(brightest(shades.red) - 240)).toBeLessThan(25);
  });

  it('强度随地磁活动增长，绿光比红光快', () => {
    const [calm, active] = [medianIntensity(1), medianIntensity(5)];
    expect(active.green / calm.green).toBeGreaterThan(active.red / calm.red);
    expect(calm.green).toBeLessThan(1);
    expect(active.green).toBeGreaterThan(5);
  });
});

describe('机位四周的极光', () => {
  const shades = shadesOf(AURORA_COLORS.eye);
  const toward = (azimuth: number, altitude: number) =>
    fromHorizontal(azimuth * RAD, altitude * RAD);
  const glow = (point: ReturnType<typeof at>, kp: number, azimuth: number, altitude: number) => {
    const aurora = auroraAt(point, NIGHT, kp);
    if (!aurora) throw new Error('应当有极光');
    return luminanceOf(auroraGlow(aurora, shades, toward(azimuth, altitude)));
  };

  it('整个极光带都在地平线以下时没有极光', () => {
    expect(auroraAt(at(22.3, 114.2), NIGHT, 9)).toBeNull();
    expect(auroraAt(at(51.5, -0.13), NIGHT, 7)).not.toBeNull();
  });

  it('苏格兰在北方低空，塔斯马尼亚在南方低空', () => {
    const scotland = at(57.5, -4.2);
    expect(glow(scotland, 4, 0, 10)).toBeGreaterThan(10 * glow(scotland, 4, 180, 10));
    const evening = Date.UTC(2026, 5, 10, 14);
    const aurora = auroraAt(at(-43.2, 147.5), evening, 6);
    if (!aurora) throw new Error('应当有极光');
    const [south, north] = [180, 0].map((azimuth) =>
      luminanceOf(auroraGlow(aurora, shades, toward(azimuth, 10))),
    );
    expect(south).toBeGreaterThan(10 * north);
  });

  it('地平线以下没有极光的光', () => {
    expect(glow(at(69.65, 18.96), 4, 0, -5)).toBe(0);
  });

  it('最亮处的平均强度即中位强度', () => {
    const aurora = auroraAt(at(69.65, 18.96), NIGHT, 3);
    if (!aurora) throw new Error('应当有极光');
    let most = 0;
    for (let north = -1500; north <= 1500; north += 20)
      most = Math.max(most, meanIntensity(aurora, [0, north]).green);
    expect(most / medianIntensity(3).green).toBeGreaterThan(0.9);
    expect(most / medianIntensity(3).green).toBeLessThanOrEqual(1);
  });

  it('沿磁力线向下，回到足迹时移向地磁极', () => {
    const [, north] = auroraAt(at(69.65, 18.96), NIGHT, 3)?.lean ?? [0, 0];
    const [, south] = auroraAt(at(-43.2, 147.5), NIGHT, 8)?.lean ?? [0, 0];
    expect(north).toBeGreaterThan(0.1);
    expect(south).toBeLessThan(-0.1);
  });
});
