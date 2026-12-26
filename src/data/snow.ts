import type { GroundLevel } from '../core/terrain/ground-levels.ts';
import type { MapWindow } from '../core/terrain/mercator.ts';
import type { Skyline } from '../core/terrain/skyline.ts';
import type { SnowDepths } from '../core/terrain/snow-change.ts';
import type { SnowPattern } from '../core/terrain/snow-line.ts';
import type { SnowSurvey } from '../core/terrain/snow-survey.ts';

/** 依据哪段时间的影像 */
export type SnowPeriod =
  /** 到此刻为止最近的 */
  | { kind: 'latest' }
  /** 到过去某天为止最近的 */
  | { kind: 'until'; toMs: number }
  /** 往年同期，各年的日期 */
  | { kind: 'past'; datesMs: number[] };

/** 拼好的积雪图。在附近移动时由此补齐，不必从头下载 */
export interface SnowSource {
  /** 近处几级地形的积雪图 */
  surveys: SnowSurvey[];
  /** 在这段时间内查找影像，UTC 毫秒；积雪推算到末尾 */
  searched: [fromMs: number, toMs: number];
  /** 其间的雪深；不可用时为 null，积雪停留在看清的那天 */
  depths: SnowDepths | null;
  /** 往年同期：有几年的资料，以及其中雪线的最低与最高值 */
  past: { years: number; lines: [lowestM: number, highestM: number] | null } | null;
}

export interface SnowRequest {
  latitude: number;
  longitude: number;
  skyline: Skyline;
  levels: GroundLevel[];
  period: SnowPeriod;
  /** 同一时段在附近已有的积雪图 */
  former?: SnowSource;
  /** 连同眼下看不见的地方一并载入，供随后移动 */
  everywhere?: true;
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
}

export interface Snow {
  /** 各级地形每格被雪覆盖的比例，0–255；windows 为各级所在的位置 */
  cover: Uint8Array[];
  /** 最近几级地形中，看清之后又被雪覆盖的比例，0–255，由雪深推算 */
  fallen: Uint8Array[];
  windows: MapWindow[];
  /** 浮雕各像素被雪覆盖的比例，0–255，供测光 */
  relief: Uint8Array;
  /** 近处积雪的分布 */
  pattern: SnowPattern;
  /** 近处看清的地面中，积雪面积的比例 */
  share: number;
  /** 近处全部地面推算到 source.searched 末尾时，积雪面积的比例；没有雪深时为 null */
  currentShare: number | null;
  /** 所用影像的日期范围，UTC 毫秒 */
  fromMs: number;
  toMs: number;
  source: SnowSource;
}

/** 没有可用的影像时 snow 为 null；draft 为补齐之前可以先用的 */
export type SnowReply =
  { snow: Snow | null } | { draft: Snow } | { progress: number } | { error: string };

interface SnowListeners {
  onDraft(snow: Snow): void;
  onProgress(fraction: number): void;
}

/** 下载、拼合与推算都在 worker 中进行，不阻塞画面。 */
export function loadSnow(
  request: SnowRequest,
  signal: AbortSignal,
  { onDraft, onProgress }: Partial<SnowListeners> = {},
) {
  return new Promise<Snow | null>((resolve, reject) => {
    const worker = new Worker(new URL('./snow.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    signal.addEventListener('abort', () => finish(() => reject(signal.reason)), { once: true });
    worker.onerror = (event) => finish(() => reject(new Error(event.message)));
    worker.onmessage = ({ data }: MessageEvent<SnowReply>) => {
      if ('progress' in data) onProgress?.(data.progress);
      else if ('draft' in data) onDraft?.(data.draft);
      else finish(() => ('snow' in data ? resolve(data.snow) : reject(new Error(data.error))));
    };
    // 逐项列出，免得把用不到的数据也复制过去
    const levels = request.levels.map(({ sky: _, ...level }) => level);
    worker.postMessage({ ...request, levels });
  });
}
