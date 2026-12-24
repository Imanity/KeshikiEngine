import type { CatalogObject } from '../../core/astro/catalog.ts';
import { dot } from '../../core/math/vec3.ts';
import { type FrameState, visibleSky } from '../frame.ts';
import type { SkyProjector } from './sky-projector.ts';

export interface CatalogEntry {
  object: CatalogObject;
  /** 比较重要性用的等效星等 */
  rank: number;
}

/** 只有编号的深空天体比有名称或在梅西耶表中的次要 */
const NUMBER_ONLY = 1.5;
/** 没有星等的多为暗星云与大型星云：有中文名的往往是热门拍摄对象 */
const [NAMED_UNKNOWN, OTHER_UNKNOWN] = [6.5, 11];

const isNumberOnly = ([name]: string[]) => /^(NGC|IC|C|Cl|Mel|HCG) ?\d/.test(name);

export function rankOf({ kind, names, magnitude }: CatalogObject) {
  if (kind === '恒星') return magnitude ?? OTHER_UNKNOWN;
  if (isNumberOnly(names)) return magnitude === null ? OTHER_UNKNOWN : magnitude + NUMBER_ONLY;
  return magnitude ?? NAMED_UNKNOWN;
}

/** 按重要性排好的恒星或深空天体，用于标注与点选。 */
export class CatalogIndex {
  private readonly entries: CatalogEntry[];

  constructor(objects: CatalogObject[]) {
    this.entries = objects
      .map((object) => ({ object, rank: rankOf(object) }))
      .sort((a, b) => a.rank - b.rank);
  }

  /** 画面中未被地景遮挡、等效星等亮于 limit 的天体 */
  visible(sky: SkyProjector, { view, celestial }: FrameState, limit: number) {
    const { center, radius } = visibleSky(view, celestial);
    const nearest = Math.cos(radius);
    const found = [];
    for (const { object, rank } of this.entries) {
      if (rank > limit) break;
      if (dot(object.direction, center) < nearest) continue;
      const { apparent, hidden } = sky.locate(object.direction);
      const at = !hidden && sky.place(apparent);
      if (at) found.push({ object, rank, at });
    }
    return found;
  }
}
