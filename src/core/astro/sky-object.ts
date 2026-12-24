import { fromLonLat, RAD, type Vec3 } from '../math/vec3.ts';
import { lightLeft } from '../photometry/remnant.ts';
import type { Kind } from './catalog.ts';
import { BODY_IDS, type BodyId, computeBody } from './ephemeris.ts';
import type { Site } from './horizontal.ts';
import { BODY_NAMES } from './names.ts';

/** 某一时刻看到的天体 */
export interface Sighting {
  /** J2000，站心 */
  direction: Vec3;
  /** 未知为 null */
  magnitude: number | null;
  /** 只有太阳系天体提供 */
  distanceAu: number | null;
  /** 视半径，弧度；恒星与大小未知的为 0 */
  angularRadius: number;
}

/** 可以标注、搜索、点选和飞往的天体 */
export interface SkyObject {
  /** 中文界面最通行的名称在前，其后为别名、编号与其他语言的名称，都可以搜索 */
  names: string[];
  /** 其他语言的标注，见 nameIn */
  translations?: { en?: string; ja?: string };
  kind: Kind;
  /** 目录中的星等；未知或随时间变化时为 null */
  magnitude: number | null;
  /** 目录中的视长轴，弧度；未知或随时间变化时为 null */
  size: number | null;
  /** 适合观察它的视场，弧度 */
  fov: number;
  /** 没有可信的位置时为 null，例如离空间站根数的历元太久 */
  sight(timeMs: number, site: Site): Sighting | null;
}

/** 同 sight，用于总有位置的天体；没有时抛错 */
export function sightingOf(object: SkyObject, timeMs: number, site: Site) {
  const sighting = object.sight(timeMs, site);
  if (!sighting) throw new Error(`此时没有${object.names[0]}可信的位置`);
  return sighting;
}

/** 位置固定的天体，方向为 J2000 */
export function fixedObject(
  object: Omit<SkyObject, 'sight'> & { direction: Vec3 },
): SkyObject & { direction: Vec3 } {
  const sighting: Sighting = {
    direction: object.direction,
    magnitude: object.magnitude,
    distanceAu: null,
    angularRadius: (object.size ?? 0) / 2,
  };
  return { ...object, sight: () => sighting };
}

const FOV_DEG: Record<BodyId, number> = {
  Sun: 60,
  Moon: 2,
  Mercury: 0.1,
  Venus: 0.1,
  Mars: 0.1,
  Jupiter: 0.3,
  Saturn: 0.1,
  Uranus: 0.05,
  Neptune: 0.05,
};

/** 日月被食时按剩余的光给出星等；日全食时没有 */
function sightBody(id: BodyId, timeMs: number, site: Site): Sighting {
  const state = computeBody(id, timeMs, site);
  if (id !== 'Sun' && id !== 'Moon') return state;
  const light = lightLeft(id, timeMs, site);
  return { ...state, magnitude: light > 0 ? state.magnitude - 2.5 * Math.log10(light) : null };
}

export const BODIES = Object.fromEntries(
  BODY_IDS.map((id): [BodyId, SkyObject] => [
    id,
    {
      names: [BODY_NAMES[id].zh, id],
      translations: BODY_NAMES[id],
      kind: '太阳系',
      magnitude: null,
      size: null,
      fov: FOV_DEG[id] * RAD,
      sight: (timeMs, site) => sightBody(id, timeMs, site),
    },
  ]),
) as Record<BodyId, SkyObject>;

/** 人马座 A* */
export const GALACTIC_CENTER = fixedObject({
  names: ['银心', 'Sgr A*'],
  translations: { en: 'Galactic Center', ja: '銀河系中心' },
  kind: '天区',
  direction: fromLonLat(266.4168 * RAD, -29.0078 * RAD),
  magnitude: null,
  size: null,
  fov: 60 * RAD,
});
