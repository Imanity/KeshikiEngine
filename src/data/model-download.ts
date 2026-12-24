import {
  type ModelTile,
  mayHaveModels,
  prominentTiles,
  type TilesetNode,
} from '../core/buildings/model-tiles.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import { keptFirst, latestFirst } from './place-cache.ts';

/** 日本国土交通省 PLATEAU 的三维城市模型，按市区町村分开；没有贴图的城市只有实测的高度 */
const CATALOG =
  'https://api.plateauview.mlit.go.jp/datacatalog/3dtiles/all-bldg-maxlod2-latest/tileset.json';
/** 流量的上限。东京都厅 1.5 km 以内共有 70 MB */
export const MODEL_BUDGET_BYTES = 40e6;
/** 网络很慢时，到了这个时间就用已有的 */
const PATIENCE_MS = 45_000;
const TIMEOUT_MS = 30_000;
/** 同时下载几块 */
const PARALLEL = 6;

export interface ModelRequest extends Point {
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
}

/** 下载的一块；city 为它所属城市的目录的网址 */
export interface LoadedModel {
  data: ArrayBuffer;
  city: string;
}

class OverBudget extends Error {}

async function request(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

async function readTileset(response: Response, base: string, site: Point) {
  const { root } = (await response.json()) as { root: TilesetNode };
  return prominentTiles(root, base, site);
}

/** 四周值得载入的瓦片，看上去最高的在前。目录随时更新，旧的网址可能失效，因此先取最新的 */
async function findTiles(site: ModelRequest, signal: AbortSignal) {
  const { keepIn } = site;
  const catalog = await latestFirst(CATALOG, site, () => request(CATALOG, signal), keepIn);
  const cities = await readTileset(catalog, CATALOG, site);
  const load = async ({ url: city }: ModelTile) => {
    const tileset = await keptFirst(city, () => request(city, signal), keepIn);
    return (await readTileset(tileset, city, site)).map((tile) => ({ ...tile, city }));
  };
  const tiles = (await Promise.all(cities.map(load))).flat();
  return tiles.sort((a, b) => b.prominence - a.prominence);
}

/** 下载四周的城市模型，到流量或时间的上限为止；没有模型的地方为空 */
export async function downloadModels(
  site: ModelRequest,
  cancelled: AbortSignal,
  report: (fraction: number) => void,
): Promise<LoadedModel[]> {
  if (!mayHaveModels(site)) return [];
  const signal = AbortSignal.any([cancelled, AbortSignal.timeout(PATIENCE_MS)]);
  const waiting = await findTiles(site, signal);
  const total = waiting.length;
  const loaded: LoadedModel[] = [];
  /** 已下载的，以及正在下载的 */
  let bytes = 0;

  const loadTile = async (url: string) => {
    let expected = 0;
    const fetchTile = async () => {
      const response = await request(url, signal);
      const size = Number(response.headers.get('content-length'));
      // 最大的一块有 14 MB，放不下时在这里停住
      if (bytes + size > MODEL_BUDGET_BYTES) {
        await response.body?.cancel();
        throw new OverBudget();
      }
      expected = size;
      bytes += size;
      return response;
    };
    const data = await (await keptFirst(url, fetchTile, site.keepIn)).arrayBuffer();
    bytes += data.byteLength - expected;
    return data;
  };

  const loadNext = async () => {
    for (let tile = waiting.shift(); tile; tile = waiting.shift()) {
      if (bytes >= MODEL_BUDGET_BYTES) return;
      try {
        loaded.push({ data: await loadTile(tile.url), city: tile.city });
        report(Math.min(1, Math.max(bytes / MODEL_BUDGET_BYTES, loaded.length / total)));
      } catch (error) {
        cancelled.throwIfAborted();
        if (error instanceof OverBudget) return;
        // 缺的几块仍按地图绘制
        console.warn('一块城市模型未能载入', error);
        if (signal.aborted) return;
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, loadNext));
  return loaded;
}
