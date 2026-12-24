import type { ImageryTile } from '../core/terrain/imagery-tiles.ts';

export interface ImageryRequest {
  tiles: ImageryTile[];
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
}

/** 逐块答复；pixels 为 RGBA */
export type ImageryReply = { tile: ImageryTile; pixels: Uint8Array } | { error: string };

/** 按给定的顺序载入影像，每到一块调用一次 onTile。有失败的仍载完其余的，再报错。 */
export function loadImagery(
  request: ImageryRequest,
  onTile: (tile: ImageryTile, pixels: Uint8Array) => void,
  signal: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL('./ground-imagery.worker.ts', import.meta.url), {
      type: 'module',
    });
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    let pending = request.tiles.length;
    const errors: string[] = [];
    signal.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
    worker.onerror = (event) => finish(() => reject(new Error(event.message)));
    worker.onmessage = ({ data }: MessageEvent<ImageryReply>) => {
      if ('error' in data) errors.push(data.error);
      else onTile(data.tile, data.pixels);
      if (--pending > 0) return;
      finish(() => (errors.length > 0 ? reject(new Error(errors[0])) : resolve()));
    };
    worker.postMessage(request);
  });
}
