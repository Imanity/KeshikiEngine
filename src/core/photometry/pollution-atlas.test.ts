import { expect, it } from 'vitest';
import { RAD } from '../math/vec3.ts';
import {
  createAtlas,
  encodeLuminance,
  packTile,
  TILE_CELLS,
  tileName,
  tilesAround,
  unpackTile,
} from './pollution-atlas.ts';

const at = (latitudeDeg: number, longitudeDeg: number) => ({
  latitude: latitudeDeg * RAD,
  longitude: longitudeDeg * RAD,
});
const filled = (luminance: number) =>
  new Uint8Array(TILE_CELLS * TILE_CELLS).fill(encodeLuminance(luminance));

it('分块压缩前后一致', () => {
  const cells = Uint8Array.from({ length: TILE_CELLS * TILE_CELLS }, (_, i) => (i * 7919) % 256);
  expect(unpackTile(packTile(cells))).toEqual(cells);
});

it('亮度编码的误差小于 0.03 等', () => {
  for (const luminance of [1e-4, 2.3e-3, 0.03]) {
    const atlas = createAtlas(new Map([['29-5', filled(luminance)]]));
    expect(Math.abs(2.5 * Math.log10(atlas(at(35, 115)) / luminance))).toBeLessThan(0.03);
  }
});

it('跨越日期变更线时两侧的分块都会载入，且插值连续', () => {
  const names = tilesAround(at(-17, 179.9), 1 * RAD);
  expect(names).toEqual(expect.arrayContaining([tileName(35, 10), tileName(0, 10)]));
  const atlas = createAtlas(new Map(names.map((name) => [name, filled(1e-3)])));
  for (const longitude of [179.99, 180, -179.99])
    expect(atlas(at(-17, longitude))).toBeCloseTo(1e-3, 4);
});

it('两极附近不请求不存在的分块', () => {
  for (const name of [...tilesAround(at(89.9, 0), 3 * RAD), ...tilesAround(at(-85, 0), 3 * RAD)]) {
    const [column, row] = name.split('-').map(Number);
    expect(column).toBeLessThan(36);
    expect(row).toBeLessThan(15);
  }
});
