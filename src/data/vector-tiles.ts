import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { keptFirst } from './place-cache.ts';

const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const TIMEOUT_MS = 8_000;

async function request(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

/** 瓦片地址随数据每周更新，须先查询 */
async function findTemplate() {
  const { tiles } = (await (await request(TILEJSON_URL)).json()) as { tiles: string[] };
  return tiles[0];
}

let template: Promise<string> | undefined;

/** OpenStreetMap 的矢量瓦片，由 OpenFreeMap 提供 */
export async function loadVectorTile(zoom: number, x: number, y: number, keepIn?: string) {
  const download = async () => {
    template ??= findTemplate();
    // 查询失败时不留下，重试才有用
    template.catch(() => {
      template = undefined;
    });
    const url = (await template)
      .replace('{z}', String(zoom))
      .replace('{x}', String(x))
      .replace('{y}', String(y));
    return request(url);
  };
  // 以不含版本的地址留存，数据更新后仍找得到
  const tile = await keptFirst(`${TILEJSON_URL}/${zoom}/${x}/${y}`, download, keepIn);
  return new VectorTile(new PbfReader(await tile.arrayBuffer()));
}
