import { Libration } from 'astronomy-engine';
import { describe, expect, it } from 'vitest';
import { rotate } from '../math/mat3.ts';
import { angleBetween, combine, RAD, toLonLat } from '../math/vec3.ts';
import {
  type BodyId,
  bodyDirection,
  bodyOrientation,
  celestialToHorizontal,
  computeBody,
  galileanMoons,
} from './ephemeris.ts';
import fixture from './horizons.fixture.json';
import { fromHorizontal, type Site, toHorizontal } from './horizontal.ts';

const ARCMINUTE = RAD / 60;

const sites = new Map(
  fixture.sites.map(({ name, latitudeDeg, longitudeDeg, elevationM }): [string, Site] => [
    name,
    { latitude: latitudeDeg * RAD, longitude: longitudeDeg * RAD, elevationM },
  ]),
);

describe('星历', () => {
  it.each(fixture.cases)('$body 在 $site $time 与 Horizons 相差小于 1′', (entry) => {
    const site = sites.get(entry.site);
    if (!site) throw new Error(`缺少机位 ${entry.site}`);
    const time = Date.parse(entry.time);
    const { direction } = bodyDirection(entry.body as BodyId, time, site);
    const actual = rotate(celestialToHorizontal(time, site), direction);
    const expected = fromHorizontal(entry.azimuthDeg * RAD, entry.altitudeDeg * RAD);
    expect(angleBetween(actual, expected)).toBeLessThan(ARCMINUTE);
  });

  it('太阳约 −26.7 等，日月视半径约 16′', () => {
    const site = { latitude: 0.5, longitude: 1.7, elevationM: 0 };
    const time = Date.parse('2026-12-23T13:00:00Z');
    expect(computeBody('Sun', time, site).magnitude).toBeCloseTo(-26.8, 0);
    for (const id of ['Sun', 'Moon'] as const)
      expect(Math.abs(computeBody(id, time, site).angularRadius / ARCMINUTE - 16)).toBeLessThan(1);
  });
});

describe('天体的朝向与卫星', () => {
  // 贴近地心，排除机位视差，才能与地心天平动比较
  const site = { latitude: 0, longitude: 0, elevationM: -6_378_000 };

  it.each(['2026-12-18T12:00Z', '2027-03-05T00:00Z', '2027-08-20T18:00Z'])(
    '%s 月面中央的经纬度与天平动相差小于 0.3°',
    (time) => {
      const timeMs = Date.parse(time);
      const { direction, distanceAu } = computeBody('Moon', timeMs, site);
      const toEarth = combine([-1, direction]);
      const [longitude, latitude] = toLonLat(
        rotate(bodyOrientation('Moon', timeMs, distanceAu), toEarth),
      );
      const { elon, elat } = Libration(new Date(timeMs));
      expect(Math.abs(Math.sin(longitude - elon * RAD)) / RAD).toBeLessThan(0.3);
      expect(Math.abs(latitude / RAD - elat)).toBeLessThan(0.3);
    },
  );

  it('伽利略卫星由内到外依次远离，木卫四不超过约 11′', () => {
    const jupiter = computeBody('Jupiter', Date.parse('2027-02-10T16:00Z'), site);
    let widest = 0;
    for (let hour = 0; hour < 17 * 24; hour += 6) {
      const moons = galileanMoons(Date.parse('2027-02-10T16:00Z') + hour * 3.6e6, jupiter);
      const separations = moons.map((moon) => angleBetween(moon.direction, jupiter.direction));
      expect(separations[0] / ARCMINUTE).toBeLessThan(2.6);
      widest = Math.max(widest, separations[3] / ARCMINUTE);
    }
    expect(widest).toBeGreaterThan(8);
    expect(widest).toBeLessThan(11);
  });
});

describe('地平坐标', () => {
  it('方位角从北向东', () => {
    expect(fromHorizontal(90 * RAD, 0)[0]).toBeCloseTo(1, 12);
    expect(fromHorizontal(0, 0)[1]).toBeCloseTo(1, 12);
  });
  it.each([0, 45, 180, 300])('方位 %d° 往返一致', (azimuth) => {
    const [az, alt] = toHorizontal(fromHorizontal(azimuth * RAD, 0.3));
    expect(az / RAD).toBeCloseTo(azimuth, 9);
    expect(alt).toBeCloseTo(0.3, 12);
  });
});
