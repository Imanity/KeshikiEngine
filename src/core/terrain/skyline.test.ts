import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { curvatureRadii, groundTrack } from './geodesy.ts';
import { fromMercator, metersPerPixel, toMercator, toPixel } from './mercator.ts';
import {
  apparentAltitude,
  computeSkyline,
  FARTHEST_M,
  flatSkyline,
  NEAREST_M,
  RELIEF_ROWS,
  STANDING,
  skylineAltitude,
} from './skyline.ts';

const dms = (d: number, m: number, s: number) => Math.sign(d) * (Math.abs(d) + m / 60 + s / 3600);

describe('地面轨迹', () => {
  it('GDA 技术手册算例：Flinders Peak → Buninyong', () => {
    const track = groundTrack(
      { latitude: dms(-37, 57, 3.7203) * RAD, longitude: dms(144, 25, 29.5244) * RAD },
      dms(306, 52, 5.37) * RAD,
    );
    const [latitude, longitude] = track(54_972.271);
    // 1″ 约 30 m，远小于高程网格间距
    expect(latitude / RAD).toBeCloseTo(dms(-37, 39, 10.1561), 3);
    expect(longitude / RAD).toBeCloseTo(dms(143, 55, 35.3839), 3);
  });

  it('两极的曲率半径为 a²/b，赤道的子午圈曲率半径为 b²/a', () => {
    const [a, b] = [6_378_137, 6_356_752.3142];
    const [pole, equator] = [curvatureRadii(Math.PI / 2), curvatureRadii(0)];
    for (const radius of [pole.primeVertical, pole.meridional])
      expect(radius).toBeCloseTo(a ** 2 / b, 2);
    expect(equator.primeVertical).toBeCloseTo(a, 6);
    expect(equator.meridional).toBeCloseTo(b ** 2 / a, 2);
  });
});

describe('墨卡托像素', () => {
  it('赤道与本初子午线位于地图中心，每级分辨率加倍', () => {
    expect(toPixel(0, 0, 1)).toEqual([512, 512]);
    expect(metersPerPixel(0, 0) / metersPerPixel(0, 3)).toBeCloseTo(8, 12);
  });

  it('与经纬度互逆，地图上缘为北纬 85.0511°', () => {
    const [latitude, longitude] = fromMercator(...toMercator(-0.7, 2.1));
    expect(latitude).toBeCloseTo(-0.7, 12);
    expect(longitude).toBeCloseTo(2.1, 12);
    expect(fromMercator(0, 0)[0] / RAD).toBeCloseTo(85.0511, 4);
  });
});

describe('天际线', () => {
  it.each([
    [true, 1.76],
    [false, 1.93],
  ])('离海面 h 处的地平俯角：计入折射（%s）时约为 %f′·√h', (refraction, perRoot) => {
    for (const eyeHeightM of [2, 100, 200]) {
      const skyline = flatSkyline({ eyeHeightM, refraction });
      const dip = (-skylineAltitude(skyline, 1) / RAD) * 60;
      expect(Math.abs(dip / (perRoot * Math.sqrt(eyeHeightM)) - 1)).toBeLessThan(0.05);
    }
  });

  it('只在有山的方位抬高，高度与公式一致', () => {
    const peak = { distance: 20_000, elevation: 3000 };
    const north = { latitude: 0.5, longitude: 1.7, elevationM: 1000, ...STANDING };
    const [peakLatitude, peakLongitude] = groundTrack(north, 90 * RAD)(peak.distance);
    const skyline = computeSkyline(
      north,
      [
        {
          fromM: NEAREST_M,
          toM: FARTHEST_M,
          spacingM: 100,
          sample: (x, y) => {
            const [latitude, longitude] = fromMercator(x, y);
            const offset = Math.hypot(latitude - peakLatitude, longitude - peakLongitude) * 6.4e6;
            return Math.max(1000, peak.elevation - offset);
          },
        },
      ],
      360,
    );
    const expected = apparentAltitude(1002, peak.elevation, peak.distance);
    expect(Math.abs(skylineAltitude(skyline, 90 * RAD) - expected) / RAD).toBeLessThan(0.1);
    expect(skylineAltitude(skyline, 270 * RAD)).toBeLessThan(0);
    // 每列末行为天际线，山顶在正东 20 km
    const summit = (RELIEF_ROWS - 1) * 360 + 90;
    const distanceOf = (fraction: number) => NEAREST_M * (FARTHEST_M / NEAREST_M) ** fraction;
    expect(distanceOf(skyline.relief[summit] / 65_535) / peak.distance).toBeCloseTo(1, 2);
    const [nearest, farthest] = skyline.bounds.slice(summit * 2, summit * 2 + 2);
    expect(distanceOf(nearest / 255)).toBeLessThan(peak.distance);
    expect(distanceOf(farthest / 255)).toBeGreaterThanOrEqual(peak.distance * 0.99);
  });

  it('已看到的比更远处能有的都高时提前停下，结果不变', () => {
    const home = { latitude: 0.5, longitude: 1.7, elevationM: 1000, ...STANDING };
    const sample = (x: number, y: number) =>
      1200 + 400 * Math.sin(x * 2e5) * Math.cos(y * 3e5) + 150 * Math.sin(x * 3e6);
    let samples = 0;
    const counted = (x: number, y: number) => {
      samples++;
      return sample(x, y);
    };
    const level = { fromM: NEAREST_M, toM: FARTHEST_M, spacingM: 500, sample: counted };
    const whole = computeSkyline(home, [level], 90);
    const everything = samples;
    const cut = computeSkyline(home, [{ ...level, highestM: 1750 }], 90);
    expect(samples - everything).toBeLessThan(everything / 2);
    expect(cut).toEqual(whole);
  });

  it('浮雕首行总是最近的地面，不受单精度舍入影响', () => {
    const home = { latitude: 0.5, longitude: 1.7, elevationM: 1000, ...STANDING };
    // 近处略有起伏，此后一路下降，直到 60 km 外的高墙
    const sample = (x: number, y: number) => {
      const [latitude, longitude] = fromMercator(x, y);
      const distance = Math.hypot(latitude - 0.5, (longitude - 1.7) * Math.cos(0.5)) * 6.371e6;
      return distance > 60_000 ? 8000 : 1000 - distance / 20 + 3 * Math.sin(longitude * 1e6);
    };
    const level = { fromM: NEAREST_M, toM: FARTHEST_M, spacingM: 2000, sample };
    const { relief } = computeSkyline(home, [level], 360);
    const firstRow = Array.from({ length: 360 }, (_, a) => relief[a]);
    expect(new Set(firstRow).size).toBe(1);
  });

  it('方位插值在正北处首尾相接', () => {
    const skyline = flatSkyline(STANDING);
    skyline.top[0] = 0.1;
    const last = skyline.azimuthCount - 0.5;
    const altitude = skylineAltitude(skyline, (last / skyline.azimuthCount) * 2 * Math.PI);
    expect(altitude).toBeCloseTo(0.05, 2);
  });
});
