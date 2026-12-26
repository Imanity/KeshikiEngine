/** 路面的种类，数值与 shaders/ground.frag.glsl 一致 */
export const SURFACE = {
  none: 0,
  /** 没有标线的沥青路 */
  plain: 1,
  /** 双向行驶，有中线与边线 */
  twoWay: 2,
  /** 单向行驶，只有边线 */
  oneWay: 3,
  unpaved: 4,
  /** 铺装的步道 */
  walkway: 5,
  /** 铺着道砟的铁路 */
  ballast: 6,
} as const;
export type Surface = Exclude<keyof typeof SURFACE, 'none'>;

/** 折线；坐标为墨卡托地图上的位置（0–1） */
export type MapLine = (readonly [x: number, y: number])[];

/** 一段道路的中心线 */
export interface RoadLine {
  points: MapLine;
  halfWidthM: number;
  surface: Surface;
  /** 供行人走的，桥头可以是台阶 */
  onFoot: boolean;
  /** 架在第几层；不是桥时为 0 */
  deckLayer: number;
}

/** OpenMapTiles 中道路的标签，见 https://openmaptiles.org/schema/#transportation */
export interface RoadTags {
  class?: string;
  subclass?: string;
  brunnel?: string;
  layer?: number;
  oneway?: number;
  ramp?: number;
  surface?: string;
}

/**
 * 路面宽度的一半，米：双向与单向。瓦片中没有宽度与车道数，按等级取常见的值：
 * 每条车道 3–3.5 m，另计路肩。
 */
const HALF_WIDTHS: Record<string, readonly [twoWay: number, oneWay: number]> = {
  motorway: [7, 5.5],
  trunk: [5.5, 4.5],
  primary: [5, 4.5],
  secondary: [4.5, 3.75],
  tertiary: [3.5, 3.5],
  busway: [3.5, 3.5],
  minor: [2.75, 2.5],
  service: [2, 2],
  track: [1.5, 1.5],
  path: [1.25, 1.25],
  rail: [1.75, 1.75],
  transit: [1.75, 1.75],
};
/** 匝道多为一条车道 */
const RAMP_M = 3;
/** 这些等级的路才画标线 */
const MARKED = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);

function surfaceOf(tags: RoadTags, kind: string): Surface {
  if (kind === 'rail' || kind === 'transit') return 'ballast';
  if (tags.surface === 'unpaved' || (kind === 'track' && tags.surface !== 'paved'))
    return 'unpaved';
  if (kind === 'path')
    // 没有注明的，城里的步道多已铺装，山间的小径多没有
    return tags.surface === 'paved' ||
      /^(footway|cycleway|pedestrian|platform|steps)$/.test(tags.subclass ?? '')
      ? 'walkway'
      : 'unpaved';
  if (!MARKED.has(kind)) return 'plain';
  return tags.oneway || tags.ramp ? 'oneWay' : 'twoWay';
}

/** 地面与桥上的路；隧道、航线与在建的不画，为 null */
export function describeRoad(tags: RoadTags): Omit<RoadLine, 'points'> | null {
  const kind = tags.class ?? '';
  const widths = HALF_WIDTHS[kind];
  if (!widths || tags.brunnel === 'tunnel' || (tags.layer ?? 0) < 0) return null;
  return {
    halfWidthM: tags.ramp ? RAMP_M : widths[tags.oneway ? 1 : 0],
    surface: surfaceOf(tags, kind),
    onFoot: kind === 'path',
    deckLayer: tags.brunnel === 'bridge' ? Math.max(1, tags.layer ?? 1) : 0,
  };
}
