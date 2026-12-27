import type { Trees } from '../core/forest/tree-line.ts';
import type { Glance, Terrain } from '../core/terrain/elevation-map.ts';
import type { LevelHeights } from '../core/terrain/ground-levels.ts';
import type { Outlook } from '../core/terrain/skyline.ts';
import { assetRoot } from './assets.ts';

export interface Surroundings {
  latitude: number;
  longitude: number;
  /** 多载入的宽度：在这个范围内移动机位也不缺瓦片 */
  marginM: number;
}

export interface TerrainRequest extends Surroundings {
  outlook: Outlook;
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
  /** 见 assets.ts */
  root: string;
}

/** 载入地形，或只下载 */
export type TerrainJob =
  ({ kind: 'survey' } & TerrainRequest) | ({ kind: 'preload' } & Surroundings);

type Result = { terrain: Terrain } | { preloaded: true };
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
  { latitude, longitude, marginM, outlook, keepIn }: Omit<TerrainRequest, 'root'>,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
) {
  const surroundings = { latitude, longitude, marginM };
  const job = { kind: 'survey', ...surroundings, outlook, keepIn, root: assetRoot() } as const;
  const result = await run(job, signal, onProgress);
  if (!('terrain' in result)) throw new Error('没有得到地形');
  return result.terrain;
}

/** 先送去地形与其上的树，此后每次只送去站在哪里、怎样看 */
export type LookoutJob =
  | { levels: LevelHeights[]; trees: Trees | null }
  | { latitude: number; longitude: number; outlook: Outlook; withImagery: boolean };
export type LookoutReply = { glance: Glance } | { error: string };

/**
 * 就现有的地形，换个位置、高度或光路再看。行走与拖动高度时每秒要看好几次，
 * 因此地形一直留在同一个 worker 里；看完一次才能看下一次。
 */
export class Lookout {
  private readonly worker = new Worker(new URL('./lookout.worker.ts', import.meta.url), {
    type: 'module',
  });
  private abandon = () => {};

  constructor(levels: LevelHeights[], trees: Trees | null) {
    this.send({ levels, trees });
  }

  /** 还没有看完便不再需要（dispose）时得到 null */
  look(
    { latitude, longitude }: Pick<Surroundings, 'latitude' | 'longitude'>,
    outlook: Outlook,
    withImagery: boolean,
  ) {
    return new Promise<Glance | null>((resolve, reject) => {
      this.abandon = () => resolve(null);
      this.worker.onerror = (event) => reject(new Error(event.message));
      this.worker.onmessage = ({ data }: MessageEvent<LookoutReply>) =>
        'error' in data ? reject(new Error(data.error)) : resolve(data.glance);
      this.send({ latitude, longitude, outlook, withImagery });
    });
  }

  private send(job: LookoutJob) {
    this.worker.postMessage(job);
  }

  dispose() {
    this.worker.terminate();
    this.abandon();
  }
}

/** 预先下载四周的瓦片，由浏览器留存；此后在 marginM 以内移动，不必再等下载。 */
export async function preloadTerrain(
  { latitude, longitude, marginM }: Surroundings,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
) {
  await run({ kind: 'preload', latitude, longitude, marginM }, signal, onProgress);
}
