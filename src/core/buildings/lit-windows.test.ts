import { describe, expect, it } from 'vitest';
import { fromHorizontal } from '../astro/horizontal.ts';
import { RAD } from '../math/vec3.ts';
import { frameView, type ViewFrame } from '../optics/projection.ts';
import {
  computeSkyline,
  flatSkyline,
  NEAREST_M,
  type Skyline,
  STANDING,
} from '../terrain/skyline.ts';
import { litGlass, OFFICE_WINDOW } from './lamps.ts';
import { litWindows } from './lit-windows.ts';
import { COLUMNS, type Silhouette } from './silhouette.ts';
import { wallsInView } from './walls-in-view.ts';

const PLAIN = flatSkyline(STANDING);
const column = (degrees: number) => (degrees * COLUMNS) / 360;
/** 由 from 到 to 的方位上，一排高 altitude 的幕墙 */
const row = (from: number, to: number, altitude: number, distanceM = 1000): Silhouette => {
  const tops = new Float32Array(COLUMNS).fill(-Math.PI / 2);
  tops.fill(altitude * RAD, column(from), column(to));
  return {
    tops,
    bottoms: new Float32Array(COLUMNS).fill(-Math.PI / 2).fill(0, column(from), column(to)),
    distances: new Float32Array(COLUMNS).fill(distanceM),
    facings: new Float32Array(COLUMNS),
    curtains: new Uint8Array(COLUMNS).fill(1),
    owners: new Uint32Array(COLUMNS),
  };
};
const looking = (azimuth: number, altitude: number, fov: number, k = 1) =>
  frameView(
    { forward: fromHorizontal(azimuth * RAD, altitude * RAD), fov: fov * RAD, k },
    900,
    600,
  );
const litAt20 = (view: ViewFrame, silhouette: Silhouette, skyline: Skyline) =>
  litWindows(wallsInView(view, silhouette, skyline), silhouette, 20);

describe('画面中亮着的窗', () => {
  it('墙占满画面时，等于墙上亮着的窗所占的比例', () => {
    const { share, luminance } = litAt20(looking(90, 40, 20), row(0, 360, 80), PLAIN);
    // 只有画面四周逐渐计入的一圈有出入
    expect(share / litGlass(20, true).share).toBeGreaterThan(0.8);
    expect(share / litGlass(20, true).share).toBeLessThan(1);
    expect(luminance).toBeCloseTo(OFFICE_WINDOW, 10);
  });

  it('山前的楼照常计入，山后的只计高出山脊的部分', () => {
    // 四周 2 km 外都是高约 11° 的山
    const hills = computeSkyline(
      { latitude: 0, longitude: 0, elevationM: 0, ...STANDING },
      [
        {
          fromM: NEAREST_M,
          toM: 10_000,
          spacingM: 100,
          sample: (x, y) => (Math.hypot(x - 0.5, y - 0.5) * 4.0075e7 > 2000 ? 400 : 0),
        },
      ],
      120,
    );
    const share = (distanceM: number) =>
      litAt20(looking(90, 10, 60), row(80, 100, 12, distanceM), hills).share;
    expect(share(1000)).toBeGreaterThan(0.01);
    expect(share(4000)).toBeLessThan(0.3 * share(1000));
  });

  it('只看天空时为零；转过去的途中逐渐变化', () => {
    const towers = row(80, 100, 15);
    expect(litAt20(looking(270, 30, 60), towers, PLAIN).share).toBe(0);
    const shares = Array.from(
      { length: 121 },
      (_, i) => litAt20(looking(i, 10, 60), towers, PLAIN).share,
    );
    const peak = Math.max(...shares);
    expect(peak).toBeGreaterThan(0.01);
    shares.slice(1).forEach((share, i) => {
      expect(Math.abs(share - shares[i])).toBeLessThan(0.08 * peak);
    });
  });
});
