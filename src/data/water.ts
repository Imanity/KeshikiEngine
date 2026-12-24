import type { Point } from '../core/photometry/pollution-atlas.ts';
import type { MapWindow } from '../core/terrain/mercator.ts';

export interface WaterRequest extends Point {
  /** 多载入的宽度，供随后移动 */
  marginM: number;
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
}

export interface Water {
  /** 各级地形每格被水覆盖的比例，0–255；windows 为各级所在的位置 */
  cover: Uint8Array[];
  windows: MapWindow[];
  /** 最近的海面；四周没有海时为 null */
  sea: Point | null;
}

export type WaterReply = { water: Water } | { progress: number } | { error: string };

/** 下载与描绘都在 worker 中进行，不阻塞画面。 */
export function loadWater(
  request: WaterRequest,
  signal: AbortSignal,
  onProgress: (fraction: number) => void = () => {},
) {
  return new Promise<Water>((resolve, reject) => {
    const worker = new Worker(new URL('./water.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    signal.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
    worker.onerror = (event) => finish(() => reject(new Error(event.message)));
    worker.onmessage = ({ data }: MessageEvent<WaterReply>) => {
      if ('progress' in data) onProgress(data.progress);
      else finish(() => ('water' in data ? resolve(data.water) : reject(new Error(data.error))));
    };
    worker.postMessage(request);
  });
}
