import type { LoneTree } from '../core/buildings/lone-tree.ts';
import type { Massing } from '../core/buildings/massing.ts';
import type { Townscape } from '../core/buildings/obstacles.ts';
import type { Sector, Visibility } from '../core/buildings/sectors.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import type { LoweredTerrain } from '../core/terrain/elevation-map.ts';
import type { LevelHeights } from '../core/terrain/ground-levels.ts';
import type { Outlook } from '../core/terrain/skyline.ts';
import { assetRoot } from './assets.ts';
import type { ModelPart } from './building-models.ts';

/** 建筑与桥上的灯，每盏的数值见 core/roads/street-lamps.ts 的 LIGHT_STRIDE；坐标同建筑 */
export interface TownLights {
  /** 桥面上的路灯 */
  decks: Float32Array;
  /** 大桥主缆上的 */
  cables: Float32Array;
  /** 航空障碍灯 */
  beacons: Float32Array;
}

/** 楼脚所立的地形 */
export interface Footing {
  levels: LevelHeights[];
  /** 已经去掉混在其中的楼高，不能再去一次 */
  bare: boolean;
  outlook: Outlook;
}

export interface BuildingRequest extends Point {
  /** 不给出时只下载，不生成形体 */
  footing?: Footing;
  /** 多载入的宽度，供随后移动，米 */
  marginM: number;
  /** 随后换上实测的城市模型；多下载至多 40 MB，目前只有日本 */
  detailed: boolean;
  /** 正在保存机位时，存入的缓存 */
  keepIn?: string;
}

export interface Buildings extends Omit<Massing, 'wallOwners'>, Visibility, Townscape {
  /** 墙与屋顶按方位、远近分成的块 */
  sectors: Sector[];
  /** 形体的坐标以这里的地面为原点 */
  site: Point & { elevationM: number };
  /** 四周数公里内的最低与最高处，相对机位地面，米；不含更远的高楼 */
  lowestM: number;
  highestM: number;
  /** 各处建筑的密集程度，见 core/buildings/built-up.ts */
  builtUp: Uint8Array<ArrayBuffer>;
  /** 载入了多远以内的；城市密集处不到设定的范围，米 */
  reachM: number;
  count: number;
  /** 实测的城市模型与地标的精细模型；其中的楼不再按地图绘制 */
  models: ModelPart[];
  /** 地标中的名木 */
  trees: LoneTree[];
  /** 实测的有几栋 */
  modelled: number;
  /** 画出了精细模型的地标，与它们的地面海拔，米 */
  landmarks: { id: string; elevationM: number }[];
  /** 其中高度为估计的 */
  guessed: number;
  /** 更远处另外画出的高楼 */
  farCount: number;
  lights: TownLights;
}

/** 交给 worker 的一项工作；root 见 assets.ts */
export interface BuildingJob {
  id: number;
  request: BuildingRequest;
  root: string;
}

/** 建筑，以及去掉楼高以后的地形；地形不必修正时为 null */
export interface Town {
  buildings: Buildings;
  lowered: LoweredTerrain | null;
  /** 只有地标的精细模型，地图上的建筑还在载入 */
  partial: boolean;
}

/** 先按地图画出建筑，再换上实测的模型 */
export type Stage = 'buildings' | 'models';

export type ReplyBody =
  { stage: Stage; progress: number } | { town: Town } | { done: true } | { error: string };

export interface BuildingEvents {
  onProgress?: (stage: Stage, fraction: number) => void;
  /** 每有一份新的结果就调用一次，后来的取代先前的 */
  onTown?: (town: Town) => void;
}

let worker: Worker | undefined;
let requests = 0;

/**
 * 下载与生成都在 worker 中进行，不阻塞画面。worker 一直保留，其中记着近来用过的瓦片：
 * 在附近移动时不必重新下载。
 */
export function loadBuildings(
  request: BuildingRequest,
  signal: AbortSignal,
  { onProgress, onTown }: BuildingEvents,
) {
  worker ??= new Worker(new URL('./buildings.worker.ts', import.meta.url), { type: 'module' });
  const [target, id] = [worker, ++requests];
  return new Promise<void>((resolve, reject) => {
    const finish = (settle: () => void) => {
      target.removeEventListener('message', receive);
      target.removeEventListener('error', fail);
      settle();
    };
    const receive = ({ data }: MessageEvent<{ id: number } & ReplyBody>) => {
      if (data.id !== id) return;
      if ('progress' in data) onProgress?.(data.stage, data.progress);
      else if ('town' in data) onTown?.(data.town);
      else finish(() => ('error' in data ? reject(new Error(data.error)) : resolve()));
    };
    const fail = (event: ErrorEvent) => finish(() => reject(new Error(event.message)));
    const cancel = () => {
      target.postMessage({ cancelled: id });
      finish(() => reject(signal.reason));
    };
    target.addEventListener('message', receive);
    target.addEventListener('error', fail);
    signal.addEventListener('abort', cancel, { once: true });
    target.postMessage({ id, request, root: assetRoot() } satisfies BuildingJob);
  });
}
