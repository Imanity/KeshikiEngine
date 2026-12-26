import type { RoadMap, Walls } from '../core/forest/clearing.ts';
import type { Forest } from '../core/forest/forest.ts';
import type { Glance } from '../core/terrain/elevation-map.ts';
import type { LevelHeights } from '../core/terrain/ground-levels.ts';
import type { Outlook } from '../core/terrain/skyline.ts';

interface Point {
  latitude: number;
  longitude: number;
}

/** 种树所依据的地形，与此刻站在哪里、怎样望出去 */
export interface Woodland {
  /** 已经去掉楼高的地形 */
  levels: LevelHeights[];
  roads: RoadMap | null;
  town: Walls | null;
  place: Point;
  outlook: Outlook;
}

export interface ForestRequest extends Point {
  /** 不给出时只下载 */
  woodland?: Woodland;
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
}

/** 树林，以及计入树木以后重新望一眼的结果 */
export interface Grown {
  forest: Forest;
  glance: Pick<Glance, 'elevationM' | 'skyline'>;
}

/** 四周没有树林时 grown 为 null */
export type ForestReply = { grown: Grown | null } | { progress: number } | { error: string };

/** 下载与种树都在 worker 中进行，不阻塞画面。 */
export function loadForest(
  request: ForestRequest,
  signal: AbortSignal,
  onProgress: (fraction: number) => void = () => {},
) {
  return new Promise<Grown | null>((resolve, reject) => {
    const worker = new Worker(new URL('./forest.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    signal.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
    worker.onerror = (event) => finish(() => reject(new Error(event.message)));
    worker.onmessage = ({ data }: MessageEvent<ForestReply>) => {
      if ('progress' in data) onProgress(data.progress);
      else finish(() => ('grown' in data ? resolve(data.grown) : reject(new Error(data.error))));
    };
    worker.postMessage(request);
  });
}
