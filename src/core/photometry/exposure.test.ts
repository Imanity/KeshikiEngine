import { describe, expect, it } from 'vitest';
import {
  autoExposure,
  autoWhiteBalance,
  blendLuminance,
  cameraExposure,
  meterLuminance,
  programFor,
  protectHighlights,
  whiteBalanceGains,
} from './exposure.ts';
import { NATURAL_SKY } from './light-pollution.ts';

describe('曝光', () => {
  it('自动曝光使夜空幽暗、白天明亮，且显示亮度随场景单调上升', () => {
    const shown = [NATURAL_SKY, 0.01, 1, 100, 4000].map((l) => l * autoExposure(l));
    expect(shown[0]).toBeCloseTo(0.04, 5);
    expect(shown[4]).toBeCloseTo(0.3, 5);
    expect(shown).toEqual([...shown].sort((a, b) => a - b));
  });

  it('符合「阳光 16 法则」：f/16、1/100 秒、ISO 100 拍摄日照下的灰卡，接近中间灰', () => {
    const gray = (0.18 * 1.0e5) / Math.PI;
    const shown = gray * cameraExposure({ iso: 100, aperture: 16, shutterS: 1 / 100 });
    expect(shown).toBeGreaterThan(0.18 / 1.5);
    expect(shown).toBeLessThan(0.18 * 1.5);
  });

  it('常用星空参数拍摄自然夜空，亮度约为自动曝光的一半到两倍', () => {
    const shown = NATURAL_SKY * cameraExposure({ iso: 6400, aperture: 2.8, shutterS: 25 });
    expect(shown / 0.04).toBeGreaterThan(0.5);
    expect(shown / 0.04).toBeLessThan(2);
  });

  it('广角时月亮不影响测光，放大后以月面为准', () => {
    const moon = { luminance: 3000, angularRadius: 0.0045, separation: 0 };
    expect(meterLuminance([1e-3], [moon], 1.5) / 1e-3).toBeLessThan(1.2);
    expect(meterLuminance([1e-3], [moon], 0.04)).toBeCloseTo(3000, 3);
  });

  it('月亮离开画面中央时曝光逐渐改变，每移动视场的百分之一不超过总变化的一成', () => {
    const fov = 0.14;
    const levels = Array.from({ length: 40 }, (_, i) => {
      const moon = { luminance: 3000, angularRadius: 0.0045, separation: (i / 100) * fov };
      return Math.log2(autoExposure(meterLuminance([0.05], [moon], fov)));
    });
    expect(levels[39] - levels[0]).toBeGreaterThan(1);
    const steps = levels.slice(1).map((level, i) => level - levels[i]);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps) / (levels[39] - levels[0])).toBeLessThan(0.1);
  });

  it('一部分画面换成较暗的墙面时，按所占的比例作对数平均', () => {
    expect(blendLuminance(4000, 250, 0)).toBe(4000);
    expect(blendLuminance(4000, 250, 0.5)).toBeCloseTo(1000);
    expect(blendLuminance(4000, 250, 1)).toBeCloseTo(250);
  });

  it('大片雪地过亮时压低曝光使其恰为白，零星的雪影响很小，不亮的雪没有影响', () => {
    const exposure = autoExposure(4000);
    const bright = 3 / exposure;
    const protect = (luminance: number, share: number) =>
      protectHighlights(exposure, { luminance, share, dominantShare: 0.15 });
    expect(protect(bright, 0.5) * bright).toBeCloseTo(1, 10);
    expect(protect(bright, 0.01) / exposure).toBeGreaterThan(0.9);
    expect(protect(bright, 0)).toBe(exposure);
    expect(protect(0.5 / exposure, 0.5)).toBe(exposure);
  });
});

describe('白平衡', () => {
  it('日光下不改变颜色，灰色亮度始终不变', () => {
    expect(whiteBalanceGains(5500)).toEqual([1, 1, 1].map((v) => expect.closeTo(v, 6)));
    const [r, g, b] = whiteBalanceGains(3500);
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 6);
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
  });

  it('自动白平衡随亮度由夜间过渡到日光', () => {
    expect(autoWhiteBalance(1e-4)).toBeLessThan(4000);
    expect(autoWhiteBalance(1e3)).toBe(5500);
  });
});

describe('自动曝光所用的相机参数', () => {
  const NIGHT = { iso: 6400, aperture: 2.8, shutterS: 20 };
  const taken = (luminance: number) => programFor(autoExposure(luminance), NIGHT);

  it('晴天缩短快门，阴天提高感光度，都用 f/8', () => {
    const [sunny, overcast] = [taken(8000), taken(500)];
    expect(sunny).toMatchObject({ iso: 100, aperture: 8 });
    expect(sunny.shutterS).toBeLessThan(1 / 250);
    expect(overcast).toMatchObject({ aperture: 8, shutterS: 1 / 250 });
    expect(overcast.iso).toBeGreaterThan(100);
  });

  it('曝光与所需的一致，且越暗越依次用尽感光度、光圈与快门', () => {
    const steps = [8000, 500, 20, 1, 0.05, 0.005].map((luminance) => {
      const settings = taken(luminance);
      expect(cameraExposure(settings) / autoExposure(luminance)).toBeCloseTo(1, 6);
      return settings;
    });
    for (const [i, next] of steps.slice(1).entries()) {
      expect(next.iso).toBeGreaterThanOrEqual(steps[i].iso);
      expect(next.aperture).toBeLessThanOrEqual(steps[i].aperture);
      if (next.shutterS > 1 / 250) expect(next).toMatchObject({ iso: 6400, aperture: 2.8 });
    }
  });

  it('不超出所设的参数', () => {
    expect(programFor(1e9, NIGHT)).toEqual(NIGHT);
    const slow = { iso: 50, aperture: 16, shutterS: 1 / 1000 };
    expect(programFor(1e9, slow)).toEqual(slow);
  });
});
