import { describe, expect, it } from 'vitest';
import { angleBetween, normalize, RAD, type Vec3 } from '../math/vec3.ts';
import type { Site } from './horizontal.ts';
import { bodyAltitude } from './night.ts';
import { lookAt, ORBIT_LIFETIME_MS, parseStations, stationState } from './station.ts';
import { stationPasses, stationTrack } from './station-pass.ts';
import fixture from './stations.fixture.json' with { type: 'json' };

const stations = parseStations(JSON.stringify(fixture.elements));
const [iss, tiangong] = stations;
const siteAt = ([latitude, longitude, elevationM]: number[]): Site => ({
  latitude: latitude * RAD,
  longitude: longitude * RAD,
  elevationM,
});
const FUJI = siteAt([35.4172, 138.8729, 982]);
const DAY_MS = 86_400_000;

describe('空间站的位置', () => {
  it('与 python-sgp4 加 ERFA 的结果相差不到 0.001° 与 10 m', () => {
    for (const [noradId, instant, observer, direction, rangeKm] of fixture.rows) {
      const station = noradId === 25544 ? iss : tiangong;
      const look = lookAt(station, Date.parse(instant as string), siteAt(observer as number[]));
      if (!look) throw new Error(`${instant} 应有位置`);
      const apart = angleBetween(look.direction, normalize(direction as Vec3)) / RAD;
      expect(apart, `${noradId} ${instant}`).toBeLessThan(0.001);
      expect(Math.abs(look.rangeKm - (rangeKm as number))).toBeLessThan(0.01);
    }
  });

  it('离根数的历元超过三天后不给出位置', () => {
    expect(iss.sight(iss.epochMs + ORBIT_LIFETIME_MS - 1000, FUJI)).not.toBeNull();
    expect(iss.sight(iss.epochMs + ORBIT_LIFETIME_MS + 1000, FUJI)).toBeNull();
  });
});

describe('空间站过境', () => {
  const span: [number, number] = [iss.epochMs - 2 * DAY_MS, iss.epochMs + 2 * DAY_MS];
  const passes = stationPasses(stations, span, FUJI);

  it('只列出天黑后受到日光、高于 10° 的，每次不到十分钟', () => {
    expect(new Set(passes.map(({ station }) => station))).toEqual(new Set(stations));
    for (const { station, from, to, peakMs, peakAltitude, magnitude } of passes) {
      expect(to - from).toBeLessThan(600_000);
      expect(peakAltitude / RAD).toBeGreaterThan(9.99);
      expect(bodyAltitude('Sun', peakMs, FUJI) / RAD).toBeLessThan(-6);
      expect(stationState(station, peakMs, FUJI)?.light).toBeGreaterThan(0);
      expect(magnitude).toBeGreaterThan(-4.5);
      expect(magnitude).toBeLessThan(4);
    }
  });

  it('各地所见最亮的一次，国际空间站亮如金星，天宫约如木星', () => {
    const everywhere = [-45, -25, 0, 25, 35, 45].flatMap((latitude) =>
      [-120, 0, 120].flatMap((longitude) =>
        stationPasses(stations, span, siteAt([latitude, longitude, 0])),
      ),
    );
    const brightest = (station: typeof iss) =>
      Math.min(...everywhere.filter((p) => p.station === station).map((p) => p.magnitude));
    expect(brightest(iss)).toBeCloseTo(-3.9, 0);
    expect(brightest(tiangong)).toBeCloseTo(-2.2, 0);
  });

  it('轨迹从地平线到地平线，日光中的部分是其中一段', () => {
    const [pass] = passes;
    const track = stationTrack(pass.station, pass.peakMs, FUJI);
    if (!track) throw new Error('过境时应有轨迹');
    const { points, lit, minutes } = track;
    for (const end of [points[0], points[points.length - 1]])
      expect(Math.asin(end.apparent[2]) / RAD).toBeLessThan(1);
    expect(lit).toHaveLength(1);
    expect(lit[0][0].timeMs).toBeLessThanOrEqual(pass.from);
    expect(minutes.every(({ timeMs }) => timeMs % 60_000 === 0)).toBe(true);
    expect(stationTrack(pass.station, points[0].timeMs - 60_000, FUJI)).toBeNull();
  });
});
