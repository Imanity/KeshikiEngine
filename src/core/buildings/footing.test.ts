import { expect, it } from 'vitest';
import { toHalf } from '../math/half-float.ts';
import { RAD } from '../math/vec3.ts';
import { levelWindow } from '../terrain/ground-levels.ts';
import { metersPerPixel, toPixel } from '../terrain/mercator.ts';
import { boxes } from './box.fixture.ts';
import { groundUnder, settlingOf } from './footing.ts';
import { solidsOf } from './model-mesh.ts';

const SITE = { latitude: 35.7 * RAD, longitude: 139.8 * RAD, refraction: true };
const ZOOM = 16;

it('楼脚取占地四周的最低处：混有楼高的高程不会把楼垫高', () => {
  const window = levelWindow(SITE.latitude, SITE.longitude, ZOOM);
  const spacingM = metersPerPixel(SITE.latitude, ZOOM);
  const heights = new Uint16Array(window.size ** 2).fill(toHalf(-2));
  const level = { ...window, spacingM, groundElevationM: 10, highestM: 40, heights };
  /** 向东、向北若干米处的一格 */
  const cell = (east: number, north: number) => {
    const [x, y] = toPixel(SITE.latitude, SITE.longitude, ZOOM);
    const [column, row] = [x + east / spacingM - window.left, y - north / spacingM - window.top];
    return Math.floor(row) * window.size + Math.floor(column);
  };
  // 占地之内混进了楼高，北侧十米外有一处低地
  for (let east = 100; east < 130; east++)
    for (let north = 200; north < 230; north++) heights[cell(east, north)] = toHalf(30);
  const [solid] = solidsOf([
    boxes({ west: 100, south: 200, width: 30, depth: 30, bottom: 5, top: 35 }),
  ]);
  if (!solid) throw new Error('没有量出楼的大小');
  expect(groundUnder([level], SITE, solid)).toBeCloseTo(-2, 1);
  heights[cell(115, 240)] = toHalf(-6);
  expect(groundUnder([level], SITE, solid)).toBeCloseTo(-6, 1);
  heights[cell(115, 270)] = toHalf(-9);
  expect(groundUnder([level], SITE, solid)).toBeCloseTo(-6, 1);
});

it('整座城市移动同样的距离，不受少数底面画到地下的楼影响', () => {
  const building = (bottom: number, groundM: number) => {
    const [solid] = solidsOf([boxes({ west: 9, south: 9, width: 9, depth: 9, bottom, top: 99 })]);
    if (!solid) throw new Error('没有量出楼的大小');
    return { solid, groundM };
  };
  const gaps = [building(35, -2), building(37.2, 0), building(31, 0), building(40, 3)];
  expect(settlingOf([...gaps, building(38, 1)])).toBeCloseTo(-37);
});
