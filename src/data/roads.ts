import type { Point } from '../core/photometry/pollution-atlas.ts';
import type { RoadLevel } from '../core/roads/road-map.ts';

/** 地面上的路，与沿路的灯 */
export interface Roads {
  /** 由近到远；lampLight 为路灯的照度，见 core/roads/street-lamps.ts */
  levels: (RoadLevel & { lampLight: Uint8Array })[];
  /** 逐盏的路灯，位置相对 site，见 packLights */
  lamps: Float32Array;
  site: Point;
}

export interface RoadRequest extends Point {
  /** 多载入的宽度，供随后移动，米；不给出时为 0 */
  marginM?: number;
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
}

export type RoadReply = { roads: Roads } | { progress: number } | { error: string };

/** 下载与描绘都在 worker 中进行，不阻塞画面。 */
export function loadRoads(
  request: RoadRequest,
  signal: AbortSignal,
  onProgress: (fraction: number) => void = () => {},
) {
  return new Promise<Roads>((resolve, reject) => {
    const worker = new Worker(new URL('./roads.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    signal.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
    worker.onerror = (event) => finish(() => reject(new Error(event.message)));
    worker.onmessage = ({ data }: MessageEvent<RoadReply>) => {
      if ('progress' in data) onProgress(data.progress);
      else finish(() => ('roads' in data ? resolve(data.roads) : reject(new Error(data.error))));
    };
    worker.postMessage(request);
  });
}
