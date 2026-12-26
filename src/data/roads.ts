import type { Point } from '../core/photometry/pollution-atlas.ts';
import type { RoadLevel } from '../core/roads/road-map.ts';

export interface RoadRequest extends Point {
  /** 多载入的宽度，供随后移动，米；不给出时为 0 */
  marginM?: number;
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
}

export type RoadReply = { levels: RoadLevel[] } | { progress: number } | { error: string };

/** 下载与描绘都在 worker 中进行，不阻塞画面。结果为各级道路图，由近到远 */
export function loadRoads(
  request: RoadRequest,
  signal: AbortSignal,
  onProgress: (fraction: number) => void = () => {},
) {
  return new Promise<RoadLevel[]>((resolve, reject) => {
    const worker = new Worker(new URL('./roads.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    signal.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
    worker.onerror = (event) => finish(() => reject(new Error(event.message)));
    worker.onmessage = ({ data }: MessageEvent<RoadReply>) => {
      if ('progress' in data) onProgress(data.progress);
      else finish(() => ('levels' in data ? resolve(data.levels) : reject(new Error(data.error))));
    };
    worker.postMessage(request);
  });
}
