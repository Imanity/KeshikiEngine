import { expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { eastNorthOf, groundTrack } from './geodesy.ts';

it.each([
  [31.2, 121.5],
  [-45, 170],
  [69, 20],
])('纬度 %d°：沿某方位前进后，由东、北两个分量能算回来', (latitude, longitude) => {
  const site = { latitude: latitude * RAD, longitude: longitude * RAD };
  for (const azimuth of [0.3, 1.8, 3.5, 5.9]) {
    const [lat, lon] = groundTrack(site, azimuth)(5000);
    const [east, north] = eastNorthOf(site)({ latitude: lat, longitude: lon });
    expect(east).toBeCloseTo(5000 * Math.sin(azimuth), 1);
    expect(north).toBeCloseTo(5000 * Math.cos(azimuth), 1);
  }
});
