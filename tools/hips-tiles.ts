import { fxy2nest, tu2fxy, vec2za, za2tu } from 'healpix-ts';
import type { Vec3 } from '../src/core/math/vec3.ts';
import { fetchCached } from './fetch-cached.ts';

export interface TilePixel {
  tile: number;
  /** 自瓦片南角起，沿东北、西北方向的像素序号 */
  ne: number;
  nw: number;
}

export function locate(dir: Vec3, order: number, tileSize = 512): TilePixel {
  const { z, a } = vec2za(...dir);
  const { t, u } = za2tu(z, a);
  const { f, x, y } = tu2fxy(2 ** order * tileSize, t, u);
  return {
    tile: fxy2nest(2 ** order, f, Math.floor(x / tileSize), Math.floor(y / tileSize)),
    ne: x % tileSize,
    nw: y % tileSize,
  };
}

export const allTiles = (order: number) => Array.from({ length: 12 * 4 ** order }, (_, i) => i);

/** 下载并解码瓦片，缓存到 .cache/{cache}/；不存在的瓦片不在结果中 */
export async function downloadTiles<T>(
  { source, cache, extension }: { source: string; cache: string; extension: string },
  order: number,
  tiles: Iterable<number>,
  decode: (data: Buffer) => T,
) {
  const queue = [...new Set(tiles)];
  const decoded = new Map<number, T>();
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let tile = queue.pop(); tile !== undefined; tile = queue.pop()) {
        const path = `Norder${order}/Dir${Math.floor(tile / 10000) * 10000}/Npix${tile}.${extension}`;
        const data = await fetchCached(`${source}/${path}`, `${cache}/${path}`);
        if (data) decoded.set(tile, decode(data));
      }
    }),
  );
  return decoded;
}
