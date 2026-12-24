import type { Terrain, Vista } from '../core/terrain/elevation-map.ts';
import type { LevelHeights } from '../core/terrain/ground-levels.ts';
import type { Outlook } from '../core/terrain/skyline.ts';

interface Surroundings {
  latitude: number;
  longitude: number;
  /** 多载入的宽度：在这个范围内移动机位也不缺瓦片 */
  marginM: number;
}

export interface TerrainRequest extends Surroundings {
  outlook: Outlook;
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
}

/** 载入地形、只下载，或就现有的地形再看一次 */
export type TerrainJob =
  | ({ kind: 'survey' } & TerrainRequest)
  | ({ kind: 'preload' } & Surroundings)
  | { kind: 'look'; latitude: number; longitude: number; levels: LevelHeights[]; outlook: Outlook };

type Result = { terrain: Terrain } | { vista: Vista } | { preloaded: true };
/** progress 为已下载的瓦片所占的比例 */
export type TerrainReply = { progress: number } | Result | { error: string };

/** 下载、解码与计算都在 worker 中进行，不阻塞画面。 */
function run(job: TerrainJob, signal: AbortSignal, onProgress?: (fraction: number) => void) {
  return new Promise<Result>((resolve, reject) => {
    const worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    signal.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
    worker.onerror = (event) => finish(() => reject(new Error(event.message)));
    worker.onmessage = ({ data }: MessageEvent<TerrainReply>) => {
      if ('progress' in data) onProgress?.(data.progress);
      else finish(() => ('error' in data ? reject(new Error(data.error)) : resolve(data)));
    };
    worker.postMessage(job);
  });
}

export async function loadTerrain(
  { latitude, longitude, marginM, outlook, keepIn }: TerrainRequest,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
) {
  const job = { kind: 'survey', latitude, longitude, marginM, outlook, keepIn } as const;
  const result = await run(job, signal, onProgress);
  if (!('terrain' in result)) throw new Error('没有得到地形');
  return result.terrain;
}

/** 就现有的地形，换个高度或光路再看 */
export async function lookAgain(
  { latitude, longitude }: Pick<Surroundings, 'latitude' | 'longitude'>,
  levels: LevelHeights[],
  outlook: Outlook,
  signal: AbortSignal,
) {
  const result = await run({ kind: 'look', latitude, longitude, levels, outlook }, signal);
  if (!('vista' in result)) throw new Error('没有得到天际线');
  return result.vista;
}

/** 预先下载四周的瓦片，由浏览器留存；此后在 marginM 以内移动，不必再等下载。 */
export async function preloadTerrain(
  { latitude, longitude, marginM }: Surroundings,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
) {
  await run({ kind: 'preload', latitude, longitude, marginM }, signal, onProgress);
}
