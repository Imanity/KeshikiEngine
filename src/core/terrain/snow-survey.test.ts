import { describe, expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { groundTrack } from './geodesy.ts';
import { windowAround, windowAxes } from './mercator.ts';
import {
  computeSkyline,
  flatSkyline,
  groundIndexAt,
  RELIEF_ROWS,
  STANDING,
  visitGround,
} from './skyline.ts';
import {
  addScene,
  alignSurvey,
  BARE,
  drapeSnow,
  locator,
  type Raster,
  SNOW,
  type SnowSurvey,
  UNSEEN,
  visibleCells,
} from './snow-survey.ts';

const HOME = { latitude: 31 * RAD, longitude: 103 * RAD };
const window = windowAround(HOME.latitude, HOME.longitude, 2_000, 100);
const everyCell = new Uint8Array(window.size ** 2).fill(1);
const blank = (): SnowSurvey => ({
  ...window,
  ground: new Uint8Array(window.size ** 2),
  seenOn: new Uint16Array(window.size ** 2),
  fromMs: 0,
  toMs: 0,
});
/** 以机位为原点、东与北为坐标轴的简易投影 */
const project = (latitude: number, longitude: number): [number, number] => [
  (longitude - HOME.longitude) * 6.371e6 * Math.cos(HOME.latitude),
  (latitude - HOME.latitude) * 6.371e6,
];
/** 西半边与东半边各为一类地物的影像 */
const halves = (west: number, east: number): Raster => ({
  westM: -3_000,
  northM: 3_000,
  spacingM: 3_000,
  width: 2,
  height: 2,
  pixels: Uint8Array.of(west, east, west, east),
});
const [VEGETATION, CLOUD, SNOWY] = [4, 9, 11];
const middle = (window.size / 2) * window.size;
const [TODAY, EARLIER] = [20_005, 20_000];

describe('拼合多日影像', () => {
  it('区分积雪、无雪与看不清', () => {
    const survey = blank();
    const seen = addScene(survey, everyCell, halves(SNOWY, CLOUD), project, TODAY);
    expect(survey.ground[middle]).toBe(SNOW);
    expect(survey.ground[middle + window.size - 1]).toBe(UNSEEN);
    expect(seen).toBeCloseTo(window.size ** 2 / 2, -2);
  });

  it('较早的影像只填补没看清的地方', () => {
    const survey = blank();
    addScene(survey, everyCell, halves(SNOWY, CLOUD), project, TODAY);
    addScene(survey, everyCell, halves(VEGETATION, VEGETATION), project, EARLIER);
    expect(survey.ground[middle]).toBe(SNOW);
    expect(survey.ground[middle + window.size - 1]).toBe(BARE);
    expect(survey.seenOn[middle]).toBe(TODAY);
    expect(survey.seenOn[middle + window.size - 1]).toBe(EARLIER);
  });

  it('不需要的格子不填', () => {
    const survey = blank();
    const none = new Uint8Array(window.size ** 2);
    expect(addScene(survey, none, halves(SNOWY, SNOWY), project, TODAY)).toBe(0);
  });
});

it('图中的位置与各行列的经纬度互逆', () => {
  const { latitudes, longitudes } = windowAxes(window);
  const [x, y] = locator(window)(latitudes[7], longitudes[12]);
  expect(x).toBeCloseTo(12, 6);
  expect(y).toBeCloseTo(7, 6);
});

it('借用附近机位的积雪图时，按地面位置对齐', () => {
  const survey = blank();
  survey.ground[middle + 5] = SNOW;
  survey.seenOn[middle + 5] = TODAY;
  const shifted = { ...window, left: window.left + 2 };
  const { ground, seenOn } = alignSurvey(survey, shifted);
  expect(ground[middle + 3]).toBe(SNOW);
  expect(seenOn[middle + 3]).toBe(TODAY);
  expect(ground.reduce((sum, state) => sum + state, 0)).toBe(SNOW);
});

describe('铺到浮雕上', () => {
  // 眼高 20 m 的平地，取样比积雪图更密
  const flat = { fromM: 100, toM: 5_000, spacingM: 50, sample: () => 0 };
  const skyline = computeSkyline(
    { ...HOME, elevationM: 0, eyeHeightM: 20, refraction: true },
    [flat],
    360,
  );

  it('浮雕中记录的距离足以定位地面', () => {
    const { azimuthCount } = skyline;
    visitGround(skyline, HOME, (index, distanceM, latitude, longitude) => {
      const azimuth = ((index % azimuthCount) / azimuthCount) * 2 * Math.PI;
      const [expectedLatitude, expectedLongitude] = groundTrack(HOME, azimuth)(distanceM);
      expect(latitude).toBeCloseTo(expectedLatitude, 12);
      expect(longitude).toBeCloseTo(expectedLongitude, 12);
    });
  });

  it('正东 1 km 处的雪出现在正东，其余方向没有', () => {
    const [latitude, longitude] = groundTrack(HOME, 90 * RAD)(1_000);
    const [x, y] = locator(window)(latitude, longitude).map(Math.round);
    const cover = new Uint8Array(window.size ** 2);
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) cover[(y + dy) * window.size + x + dx] = 255;
    const draped = drapeSnow(skyline, HOME, [{ window, cover }]);
    const at = (azimuthDeg: number) => {
      const index = groundIndexAt(skyline, azimuthDeg * RAD, -20 / 1_000);
      return index === null ? null : draped[index];
    };
    expect(at(90)).toBeGreaterThan(200);
    for (const azimuth of [0, 60, 120, 270]) expect(at(azimuth)).toBe(0);
  });

  it('只标出比给定距离更远、看得见的格子', () => {
    const cells = visibleCells(window, skyline, HOME, 1_000);
    expect(cells[middle + window.size / 2]).toBe(0);
    expect(cells.reduce((sum, value) => sum + value, 0)).toBeGreaterThan(0);
  });

  it('浮雕没有记录的脚边也算看得见', () => {
    const fine = windowAround(HOME.latitude, HOME.longitude, 1_000, 16);
    const cells = visibleCells(fine, skyline, HOME, 0);
    const locate = locator(fine);
    for (let azimuth = 0; azimuth < 360; azimuth += 15)
      for (const distanceM of [0, 20, 50, 80, 100]) {
        const [x, y] = locate(...groundTrack(HOME, azimuth * RAD)(distanceM)).map(Math.round);
        expect(cells[y * fine.size + x]).toBe(1);
      }
  });
});

it('天际线以上没有地面，俯视时取最近的地面', () => {
  const skyline = flatSkyline(STANDING);
  expect(groundIndexAt(skyline, 1, 0.1)).toBeNull();
  expect(groundIndexAt(skyline, 0, -1)).toBe(0);
  const top = groundIndexAt(skyline, 0, skyline.top[0]);
  expect(top).toBe((RELIEF_ROWS - 1) * skyline.azimuthCount);
});
