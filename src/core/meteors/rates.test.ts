import { describe, expect, test } from 'vitest';
import { fromHorizontal } from '../astro/horizontal.ts';
import { RAD } from '../math/vec3.ts';
import { cameraView } from '../optics/camera.ts';
import { perception } from './flux.ts';
import { fullFrame, nightOf, siteAt } from './night.fixture.ts';
import type { NightSample, Stream } from './night.ts';
import { angularSpeed, cameraRate, eyeLimit, eyeRate, skyCells } from './rates.ts';
import { SHOWERS } from './showers.ts';

const PERSEIDS = SHOWERS.find(({ id }) => id === 'PER') as (typeof SHOWERS)[number];
/** 海平面处天顶方向的消光，见 atmosphere.ts */
const ZENITH_EXTINCTION = nightOf(Date.UTC(2027, 7, 13, 0), 1 / 3, siteAt(30, 0, 0))[0].extinction;

/** 使天顶的极限星等恰为 limit 的背景亮度 */
function luminanceFor(limit: number) {
  let [low, high] = [1e-6, 10];
  for (let i = 0; i < 60; i++) {
    const middle = Math.sqrt(low * high);
    if (eyeLimit(middle) > limit + ZENITH_EXTINCTION) low = middle;
    else high = middle;
  }
  return low;
}

const uniform = (limit: number): NightSample => ({
  timeMs: 0,
  celestial: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  extinction: ZENITH_EXTINCTION,
  luminance: Array(108).fill(luminanceFor(limit)),
  clouds: null,
  streams: [],
});
const stream = (altitudeDeg: number): Stream => {
  const overhead = fromHorizontal(0, altitudeDeg * RAD);
  return { shower: PERSEIDS, zhr: 110, radiant: overhead, overhead };
};

describe('肉眼可见的数量', () => {
  // ZHR·sin h·r^(lm − 6.5)，IMO 的定义
  test.each([
    [6, 64],
    [5.5, 43.3],
    [4.5, 19.7],
  ])('英仙座流星雨，辐射点高 60°，极限星等 %f', (limit, expected) => {
    expect(eyeRate(uniform(limit), stream(60), null) / expected).toBeCloseTo(1, 1);
  });

  test('辐射点越低越少', () => {
    const [high, low] = [90, 30].map((altitude) => eyeRate(uniform(5.5), stream(altitude), null));
    expect(low / high).toBeCloseTo(0.5, 6);
  });

  test('刚达到极限的流星几乎都会漏看', () => {
    expect(perception(-0.5)).toBe(0);
    expect(perception(0)).toBeLessThan(0.01);
    expect(perception(4)).toBeCloseTo(0.5, 1);
    expect(perception(8)).toBeGreaterThan(0.99);
  });
});

test('角速度与 IMO 日历表 3 相符', () => {
  // 流星都按 100 km 高计算；表中 60 km/s 一组小约一成，相当于发光更高
  const speed = (kmPerS: number, altitudeDeg: number, elongationDeg: number) => {
    const direction = fromHorizontal(0, altitudeDeg * RAD);
    const radiant = fromHorizontal(0, (altitudeDeg + elongationDeg) * RAD);
    const distance = 100 / Math.sin(altitudeDeg * RAD);
    return angularSpeed({ ...PERSEIDS, speed: kmPerS }, direction, radiant, distance) / RAD;
  };
  for (const [actual, listed] of [
    [speed(40, 90, 90), 23],
    [speed(60, 40, 40), 13],
    [speed(25, 60, 20), 4.3],
  ]) {
    expect(actual / listed).toBeGreaterThan(0.9);
    expect(actual / listed).toBeLessThan(1.15);
  }
});

describe('相机记录的数量，与 Alan Dyer 的实拍张数对照（amazingsky.net）', () => {
  const cases = [
    // 2017 年双子座流星雨，亚利桑那；前四组用来标定信噪比阈值
    {
      name: '14 mm f/2.5 朝东 3.25 小时',
      id: 'GEM',
      site: siteAt(31.9, -109.2, 1700),
      from: Date.UTC(2017, 11, 14, 2),
      hours: 3.25,
      camera: fullFrame(14, false, 26),
      settings: { aperture: 2.5, shutterS: 30, iso: 6400 },
      aim: [75, 35],
      recorded: 40,
    },
    {
      name: '14 mm f/2.5 朝东南 107 分钟',
      id: 'GEM',
      site: siteAt(31.9, -109.2, 1700),
      from: Date.UTC(2017, 11, 14, 4),
      hours: 1.78,
      camera: fullFrame(14, true, 26),
      settings: { aperture: 2.5, shutterS: 30, iso: 6400 },
      aim: [135, 45],
      recorded: 22,
    },
    {
      name: '24 mm f/2.5 跟踪 5 小时',
      id: 'GEM',
      site: siteAt(31.9, -109.2, 1700),
      from: Date.UTC(2017, 11, 14, 3, 30),
      hours: 5,
      camera: fullFrame(24, false, 21),
      settings: { aperture: 2.5, shutterS: 60, iso: 6400 },
      aim: [150, 45],
      recorded: 50,
    },
    {
      name: '14 mm f/2.5 辐射点在头顶 94 分钟',
      id: 'GEM',
      site: siteAt(31.9, -109.2, 1700),
      from: Date.UTC(2017, 11, 14, 7),
      hours: 1.57,
      camera: fullFrame(14, true, 26),
      settings: { aperture: 2.5, shutterS: 30, iso: 6400 },
      aim: [200, 50],
      recorded: 32,
    },
    // 以下两组没有参与标定
    {
      name: '2016 年英仙座 16 mm f/3.2 朝北 1 小时',
      id: 'PER',
      site: siteAt(49.6, -109.9, 1000),
      from: Date.UTC(2016, 7, 12, 7, 38),
      hours: 1,
      camera: fullFrame(16, false, 20),
      settings: { aperture: 3.2, shutterS: 40, iso: 6400 },
      aim: [0, 35],
      recorded: 10,
    },
    {
      name: '2015 年双子座 35 mm f/2 朝西北 3 小时',
      id: 'GEM',
      site: siteAt(34.08, -107.6, 2124),
      from: Date.UTC(2015, 11, 14, 4),
      hours: 3,
      camera: fullFrame(35, false, 20),
      settings: { aperture: 2, shutterS: 32, iso: 3200 },
      aim: [315, 25],
      recorded: 24,
    },
  ];

  test.each(cases)('$name', ({ id, site, from, hours, camera, settings, aim, recorded }) => {
    const [azimuth, altitude] = aim.map((degrees) => degrees * RAD);
    const cells = skyCells(cameraView(camera, { azimuth, altitude, roll: 0 }), null);
    const samples = nightOf(from, hours, site);
    const hourly = samples.flatMap((sample) =>
      sample.streams
        .filter(({ shower }) => shower.id === id)
        .map((active) => cameraRate(sample, active, camera, settings, cells)),
    );
    const expected = (hourly.reduce((sum, rate) => sum + rate, 0) / samples.length) * hours;
    expect(expected / recorded).toBeGreaterThan(1 / 1.7);
    expect(expected / recorded).toBeLessThan(1.7);
  });
});
