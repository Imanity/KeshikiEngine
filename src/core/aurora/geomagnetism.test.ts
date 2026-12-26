import { describe, expect, it } from 'vitest';
import { rotate } from '../math/mat3.ts';
import { combine, fromLonLat, RAD, toLonLat } from '../math/vec3.ts';
import {
  DIPOLE_CENTER,
  GEOMAGNETIC_POLE,
  geographic,
  geomagnetic,
  magneticFrame,
  magneticLocalTime,
} from './geomagnetism.ts';

const at = (latitude: number, longitude: number) => ({
  latitude: latitude * RAD,
  longitude: longitude * RAD,
});
const TROMSO = at(69.65, 18.96);

describe('IGRF-14 的偏心偶极', () => {
  it('地磁北极约在 80.8°N、72.8°W', () => {
    expect(GEOMAGNETIC_POLE.latitude / RAD).toBeCloseTo(80.8, 0);
    expect(GEOMAGNETIC_POLE.longitude / RAD).toBeCloseTo(-72.76, 0);
  });

  it('中心向西太平洋偏约 600 km', () => {
    const [longitude, latitude] = toLonLat(DIPOLE_CENTER);
    expect(Math.abs(Math.hypot(...DIPOLE_CENTER) * 6371 - 600)).toBeLessThan(60);
    expect(Math.abs(latitude / RAD - 22)).toBeLessThan(6);
    expect(Math.abs(longitude / RAD - 137)).toBeLessThan(8);
  });

  it('地磁纬度接近通行的修正地磁纬度', () => {
    const latitude = (lat: number, lon: number) => geomagnetic(at(lat, lon)).latitude / RAD;
    expect(Math.abs(latitude(69.65, 18.96) - 66.5)).toBeLessThan(1.5);
    expect(Math.abs(latitude(51.5, -0.13) - 50)).toBeLessThan(1.5);
    expect(latitude(-42.88, 147.33)).toBeLessThan(-50);
  });

  it.each([
    [51.5, -0.13],
    [-42.9, 147.3],
    [0, -170],
  ])('地磁坐标可以换算回来：%d, %d', (latitude, longitude) => {
    const back = geographic(geomagnetic(at(latitude, longitude)));
    expect(back.latitude / RAD).toBeCloseTo(latitude, 8);
    expect(back.longitude / RAD).toBeCloseTo(longitude, 8);
  });
});

describe('磁地方时', () => {
  // 时差为 −2 分钟，太阳直射 23.4°N、0.5°E
  const SOLSTICE = Date.UTC(2026, 5, 21, 12);

  it('太阳直射处约为 12 时，对侧约为 0 时', () => {
    const subsolar = at(23.44, 0.5);
    expect(magneticLocalTime(subsolar, SOLSTICE)).toBeCloseTo(12, 1);
    const { longitude } = geomagnetic(subsolar);
    const opposite = geographic({ latitude: 60 * RAD, longitude: longitude + Math.PI });
    const hour = magneticLocalTime(opposite, SOLSTICE);
    expect(Math.min(hour, 24 - hour)).toBeLessThan(0.05);
  });

  it('由机位看四周的坐标系与地磁经纬度一致', () => {
    const { axes, center } = magneticFrame(TROMSO, SOLSTICE);
    const zenith = combine([1, rotate(axes, [0, 0, 1])], [-1, center]);
    const [hourAngle, latitude] = toLonLat(zenith);
    expect(latitude).toBeCloseTo(geomagnetic(TROMSO).latitude, 10);
    const hours = (hourAngle / (2 * Math.PI)) * 24;
    expect((hours + 24) % 24).toBeCloseTo(magneticLocalTime(TROMSO, SOLSTICE), 8);
  });

  it('坐标系的北与东指向地理上的北与东', () => {
    const { axes, center } = magneticFrame(TROMSO, SOLSTICE);
    const step = 0.01;
    const north = combine([1, rotate(axes, [0, Math.sin(step), Math.cos(step)])], [-1, center]);
    const moved = geomagnetic({ ...TROMSO, latitude: TROMSO.latitude + step });
    expect(toLonLat(north)[1]).toBeCloseTo(moved.latitude, 8);
    expect(fromLonLat(0, 0)).toEqual([1, 0, 0]);
  });
});
