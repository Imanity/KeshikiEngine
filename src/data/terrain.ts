import type { Terrain } from '../core/terrain/elevation-map.ts';

export interface TerrainRequest {
  latitude: number;
  longitude: number;
  /** 多载入的宽度：在这个范围内移动机位也不缺瓦片 */
  marginM: number;
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
  /** 只下载，不计算 */
  preload?: true;
}

/** progress 为已下载的瓦片所占的比例；只下载时 terrain 为 null */
export type TerrainReply = { progress: number } | { terrain: Terrain | null } | { error: string };

/** 下载、解码与计算都在 worker 中进行，不阻塞画面。 */
function run(request: TerrainRequest, signal: AbortSignal, onProgress: (fraction: number) => void) {
  return new Promise<Terrain | null>((resolve, reject) => {
    const worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    signal.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
    worker.onerror = (event) => finish(() => reject(new Error(event.message)));
    worker.onmessage = ({ data }: MessageEvent<TerrainReply>) => {
      if ('progress' in data) onProgress(data.progress);
      else
        finish(() => ('terrain' in data ? resolve(data.terrain) : reject(new Error(data.error))));
    };
    worker.postMessage(request);
  });
}

export async function loadTerrain(
  { latitude, longitude, marginM, keepIn }: Omit<TerrainRequest, 'preload'>,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
) {
  const terrain = await run({ latitude, longitude, marginM, keepIn }, signal, onProgress);
  if (!terrain) throw new Error('没有得到地形');
  return terrain;
}

/** 预先下载四周的瓦片，由浏览器留存；此后在 marginM 以内移动，不必再等下载。 */
export async function preloadTerrain(
  { latitude, longitude, marginM }: Omit<TerrainRequest, 'preload' | 'keepIn'>,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
) {
  await run({ latitude, longitude, marginM, preload: true }, signal, onProgress);
}
