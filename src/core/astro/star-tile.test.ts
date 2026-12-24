import { expect, it } from 'vitest';
import { angleBetween, fromLonLat, RAD, type Vec3 } from '../math/vec3.ts';
import { starIlluminance } from '../photometry/star-color.ts';
import { decodeStarTile, encodeStar } from './star-tile.ts';

it.each([
  [83.8, -5.4],
  [10.7, 41.3],
  [0.01, 89.7],
  [359.9, -88],
  [180, 0],
])('分块编码后可还原：赤经 %d°、赤纬 %d°', (ra, dec) => {
  const direction = fromLonLat(ra * RAD, dec * RAD);
  const { tile, record } = encodeStar({ direction, magnitude: 10.3, bv: 0.65 });
  const { count, directions, illuminances } = decodeStarTile(tile, record.slice().buffer);
  expect(count).toBe(1);
  expect(angleBetween([...directions] as Vec3, direction) / RAD).toBeLessThan(0.7 / 3600);
  const expected = starIlluminance(10.3, 0.65);
  expected.forEach((value, i) => {
    expect(illuminances[i] / value).toBeCloseTo(1, 1);
  });
});
