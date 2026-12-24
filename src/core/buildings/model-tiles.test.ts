import { expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import { mayHaveModels, prominentTiles, type TilesetNode } from './model-tiles.ts';

const SITE = { latitude: 35.7 * RAD, longitude: 139.8 * RAD };
const BASE = 'https://example.com/city/tileset.json';

/** 由机位向东 eastDeg 处、宽约 100 m 的一块 */
const block = (uri: string, eastDeg: number, heightM: number, children?: TilesetNode[]) => {
  const west = SITE.longitude + eastDeg * RAD;
  const region = [west, SITE.latitude, west + 0.001 * RAD, SITE.latitude + 0.001 * RAD];
  return { boundingVolume: { region: [...region, 0, heightM] }, content: { uri }, children };
};

it('只取最细的一级，网址相对于目录', () => {
  const root = block('coarse.b3dm', 0, 200, [
    block('west.b3dm', 0, 200),
    block('e.b3dm', 0.01, 90),
  ]);
  const tiles = prominentTiles(root, BASE, SITE);
  expect(tiles.map(({ url }) => url)).toEqual([
    'https://example.com/city/west.b3dm',
    'https://example.com/city/e.b3dm',
  ]);
  // 机位就在其中的按 100 m 计；0.01° 在这一纬度约为 905 m
  expect(tiles[0].prominence).toBeCloseTo(2);
  expect(tiles[1].prominence).toBeCloseTo(90 / 905, 3);
});

it('远处只留下高楼：10 km 外的晴空塔仍值得载入，百米的楼不必', () => {
  const urls = (heightM: number) =>
    prominentTiles(block('a.glb', 0.11, heightM), BASE, SITE).length;
  expect(urls(634)).toBe(1);
  expect(urls(100)).toBe(0);
});

it('没有经纬度范围的目录无法使用', () => {
  expect(() => prominentTiles({ boundingVolume: {} }, BASE, SITE)).toThrow('范围');
});

it('只在日本查询目录', () => {
  const at = (latitude: number, longitude: number) =>
    mayHaveModels({ latitude: latitude * RAD, longitude: longitude * RAD });
  const inside = [at(35.68, 139.69), at(43.06, 141.35), at(26.21, 127.68), at(34.65, 129.47)];
  expect(inside).toEqual([true, true, true, true]);
  // 首尔、釜山、济州、符拉迪沃斯托克、上海、台北
  const outside = [at(37.57, 126.98), at(35.18, 129.08), at(33.5, 126.53), at(43.12, 131.9)];
  expect([...outside, at(31.23, 121.47), at(25.03, 121.56)]).not.toContain(true);
});
