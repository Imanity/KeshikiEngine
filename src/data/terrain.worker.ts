import type { TileLoader } from '../core/terrain/elevation-grid.ts';
import { surveyTerrain, terrainTiles } from '../core/terrain/elevation-map.ts';
import { TERRAIN_TILE_SIZE } from '../core/terrain/mercator.ts';
import { elevationTileUrl, requestElevations } from './elevation-tiles.ts';
import { loadOutcrops } from './landmarks.ts';
import { loadPeaks } from './peaks.ts';
import { keep, keptFirst } from './place-cache.ts';
import type { Surroundings, TerrainJob, TerrainReply, TerrainRequest } from './terrain.ts';

const ATTEMPTS = 2;

/** Terrarium 编码：海拔 = R·256 + G + B/256 − 32768 */
async function decode(tile: Response) {
  if (!tile.ok) return new Float32Array(TERRAIN_TILE_SIZE ** 2);
  const image = await createImageBitmap(await tile.blob(), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('无法创建二维画布');
  context.drawImage(image, 0, 0);
  image.close();
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  // 逐个写入比 Float32Array.from 快十几倍，一个机位可省 0.3 秒
  const elevations = new Float32Array(data.length / 4);
  for (let i = 0; i < elevations.length; i++)
    elevations[i] = data[i * 4] * 256 + data[i * 4 + 1] + data[i * 4 + 2] / 256 - 32_768;
  return elevations;
}

async function loadTile(zoom: number, x: number, y: number, keepIn?: string) {
  const url = elevationTileUrl(zoom, x, y);
  for (let attempt = 1; ; attempt++) {
    try {
      const tile = await keptFirst(url, () => requestElevations(url));
      const elevations = await decode(tile.clone());
      // 解不开的内容不能留在保存的机位里
      if (keepIn) await keep(keepIn, url, tile);
      return elevations;
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
    }
  }
}

/** 载入一块后报告进度，各块同时开始 */
function counted<A extends unknown[], T>(load: (...parameters: A) => Promise<T>) {
  let [started, finished] = [0, 0];
  return async (...parameters: A) => {
    started++;
    const result = await load(...parameters);
    self.postMessage({ progress: ++finished / started } satisfies TerrainReply);
    return result;
  };
}

function survey({ latitude, longitude, marginM, outlook, keepIn, root }: TerrainRequest) {
  const peaks = loadPeaks(latitude, longitude, marginM, keepIn).catch((error) => {
    console.warn('山峰数据载入失败，尖峰可能偏低', error);
    return null;
  });
  const loader: TileLoader = counted((zoom, x, y) => loadTile(zoom, x, y, keepIn));
  const outcrops = loadOutcrops({ latitude, longitude }, root);
  return surveyTerrain(latitude, longitude, outlook, loader, peaks, outcrops, marginM);
}

/** 只下载，由浏览器留存；不占用解码与计算的时间 */
async function preload({ latitude, longitude, marginM }: Surroundings) {
  const load = counted((zoom: number, x: number, y: number) => {
    const url = elevationTileUrl(zoom, x, y);
    return keptFirst(url, () => requestElevations(url));
  });
  const tiles = terrainTiles(latitude, longitude, marginM);
  await Promise.all([
    loadPeaks(latitude, longitude, marginM),
    ...tiles.map(({ zoom, x, y }) => load(zoom, x, y)),
  ]);
}

async function work(job: TerrainJob): Promise<TerrainReply> {
  if (job.kind === 'survey') return { terrain: await survey(job) };
  await preload(job);
  return { preloaded: true };
}

self.onmessage = async ({ data }: MessageEvent<TerrainJob>) => {
  const reply = await work(data).catch((error): TerrainReply => ({ error: String(error) }));
  const levels = 'terrain' in reply ? reply.terrain.levels : [];
  const transfer = levels.flatMap((l) => [l.heights, l.normals, l.sky].map(({ buffer }) => buffer));
  self.postMessage(reply, { transfer });
};
