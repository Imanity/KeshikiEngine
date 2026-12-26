import type { MapWindow } from '../core/terrain/mercator.ts';
import type { Skyline } from '../core/terrain/skyline.ts';

export interface SeasonRequest {
  latitude: number;
  longitude: number;
  skyline: Skyline;
  /** 取哪天前后的颜色，UTC 毫秒 */
  dateMs: number;
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
}

/** 当季的地表颜色 */
export interface Season {
  /** 与现有影像之比，由近到远，见 core/terrain/season-colors.ts；windows 为各幅所在的位置 */
  maps: Uint8Array[];
  windows: MapWindow[];
  /** 主要取自哪几天的影像，由早到晚，UTC 毫秒 */
  daysMs: number[];
}

/** 没有可用的影像时 season 为 null */
export type SeasonReply = { season: Season | null } | { progress: number } | { error: string };

/** 下载与比较都在 worker 中进行，不阻塞画面。 */
export function loadSeason(
  request: SeasonRequest,
  signal: AbortSignal,
  onProgress?: (fraction: number) => void,
) {
  return new Promise<Season | null>((resolve, reject) => {
    const worker = new Worker(new URL('./season.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    signal.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
    worker.onerror = (event) => finish(() => reject(new Error(event.message)));
    worker.onmessage = ({ data }: MessageEvent<SeasonReply>) => {
      if ('progress' in data) onProgress?.(data.progress);
      else finish(() => ('season' in data ? resolve(data.season) : reject(new Error(data.error))));
    };
    worker.postMessage(request);
  });
}
