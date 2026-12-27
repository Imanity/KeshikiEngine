import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { toHalf } from '../math/half-float.ts';
import { groundTrack } from '../terrain/geodesy.ts';
import { levelWindow, NEAREST_ZOOM } from '../terrain/ground-levels.ts';
import { metersPerPixel } from '../terrain/mercator.ts';
import { type Box, boxes } from './box.fixture.ts';
import { LANDMARKS, type Landmark } from './landmark.ts';
import { parseLandmark } from './landmark-file.ts';
import { footholdAt, outcropAt, outcropOf } from './outcrops.ts';

const HOME = { latitude: 0.6, longitude: 2.4 };
/** HOME 以东、以北若干米处 */
const near = (from: typeof HOME, east: number, north: number) => {
  const [latitude, longitude] = groundTrack(from, Math.atan2(east, north))(Math.hypot(east, north));
  return { latitude, longitude };
};
const block = (west: number, width: number, bottom: number, top: number): Box => ({
  west,
  width,
  bottom,
  top,
  south: -10,
  depth: 20,
});
const topsOf = (...list: Box[]) => {
  const { positions, indices } = boxes(...list);
  const outcrops = [
    outcropOf({ positions, normals: positions, indices: indices as Uint32Array }, HOME),
  ];
  return (east: number, north = 0) => outcropAt(outcrops, near(HOME, east, north));
};

describe('礁石上站得住人的高度', () => {
  it('由水下连到顶的岩石站在顶上，四周是海', () => {
    const topAt = topsOf(block(-10, 20, -3, 4));
    expect(topAt(0)).toBeCloseTo(4, 5);
    expect(topAt(8, -8)).toBeCloseTo(4, 5);
    expect(topAt(14)).toBe(Number.NEGATIVE_INFINITY);
  });

  it('叠在一起的两块取上面的，悬空的不算', () => {
    const topAt = topsOf(block(-10, 20, -3, 4), block(-10, 10, 3, 6), block(-10, 20, 9, 11));
    expect(topAt(-5)).toBeCloseTo(6, 5);
    expect(topAt(5)).toBeCloseTo(4, 5);
  });

  it('去掉了底面的岩石也一样', () => {
    const { positions, indices } = boxes(block(-10, 20, -3, 4));
    const open = Uint32Array.from((indices as Uint32Array).slice(0, -6));
    const outcrop = outcropOf({ positions, normals: positions, indices: open }, HOME);
    expect(outcropAt([outcrop], HOME)).toBeCloseTo(4, 5);
  });

  it('拱洞下面是海，柱子上站不住人', () => {
    const arch = topsOf(block(-10, 6, -3, 12), block(4, 6, -3, 12), block(-10, 20, 8, 12));
    expect(arch(0)).toBe(Number.NEGATIVE_INFINITY);
    expect(arch(-7)).toBeCloseTo(12, 5);
    const pillar = topsOf(block(-10, 20, -3, 2), { ...block(0, 1, 1, 9), south: 0, depth: 1 });
    expect(pillar(0.5, 0.5)).toBeCloseTo(2, 5);
  });
});

it('脚下的高度以地形的零点量起，没有礁石时就是地形', () => {
  const window = levelWindow(HOME.latitude, HOME.longitude, NEAREST_ZOOM);
  const { positions, indices } = boxes(block(-10, 20, -3, 4));
  const level = {
    ...window,
    spacingM: metersPerPixel(HOME.latitude, NEAREST_ZOOM),
    groundElevationM: 1,
    // 地形的海拔处处为 0
    heights: new Uint16Array(window.size ** 2).fill(toHalf(-1)),
    highestM: -1,
    outcrops: [outcropOf({ positions, normals: positions, indices: indices as Uint32Array }, HOME)],
  };
  expect(footholdAt([level], HOME)).toBeCloseTo(3, 5);
  expect(footholdAt([level], near(HOME, 30, 0))).toBeCloseTo(-1, 5);
});

describe('随库发布的礁石', () => {
  const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url));
  const outcropsOf = (landmark: Landmark) => {
    const file = gunzipSync(read(`public/data/landmarks/${landmark.id}.bin`));
    return [outcropOf(parseLandmark(new Uint8Array(file).buffer), landmark)];
  };
  const [TORII, CANDLE] = ['itsukushima-torii', 'rosoku-jima'];
  const rocks = LANDMARKS.filter(({ id, ground }) => ground?.sea && id !== TORII && id !== CANDLE);

  it.each(rocks.map((landmark) => [landmark.id, landmark] as const))(
    '%s 的岩顶站得上去',
    (_, landmark) => {
      const [{ topsM }] = outcropsOf(landmark);
      const highest = topsM.reduce((most, top) => Math.max(most, top), 0);
      expect(highest).toBeGreaterThan(0.6 * landmark.heightM);
      expect(highest).toBeLessThanOrEqual(landmark.heightM + 0.01);
    },
  );

  it('严岛的大鸟居立在水中，柱子上站不住人', () => {
    const [{ topsM }] = outcropsOf(LANDMARKS.find(({ id }) => id === TORII) as Landmark);
    expect(topsM.every((top) => top === 0)).toBe(true);
  });

  it('蜡烛岛的岩柱上宽下窄，站得住人的只有岩脚', () => {
    const [{ topsM }] = outcropsOf(LANDMARKS.find(({ id }) => id === CANDLE) as Landmark);
    const highest = topsM.reduce((most, top) => Math.max(most, top), 0);
    expect(highest).toBeGreaterThan(1);
    expect(highest).toBeLessThan(4);
  });

  const oarai = LANDMARKS.find(({ id }) => id === 'oarai-torii') as Landmark;

  // 相机的海拔由照片求得，见 landmarks/photos/oarai-torii.json。礁石取自 1 m 高程，会低几十厘米
  it('大洗：站在礁石上拍照的人，眼睛在礁石以上', () => {
    const outcrops = outcropsOf(oarai);
    const { photos } = JSON.parse(read('landmarks/photos/oarai-torii.json').toString('utf8'));
    for (const name of ['rocks', 'wide', 'dusk', 'side']) {
      const [east, north, up] = photos[name].camera.at;
      const heldM = up - outcropAt(outcrops, near(oarai, east, north));
      expect(heldM, name).toBeGreaterThan(0.8);
      expect(heldM, name).toBeLessThan(2.8);
    }
  });
});
