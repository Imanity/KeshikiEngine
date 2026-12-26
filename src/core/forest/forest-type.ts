import { smoothstep } from '../math/smoothstep.ts';
import { RAD } from '../math/vec3.ts';

/** 附近的林型 */
export interface ForestType {
  /** 针叶树所占的比例 */
  conifer: number;
  /** 阔叶树中，冬天落叶的比例 */
  deciduous: number;
}

/*
 * 取自 MODIS 每年的地表分类（MCD12Q1，IGBP 方案），每格约 500 m。
 * 瓦片只有颜色；各类的颜色见 https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_IGBP_Land_Cover_Type.xml
 */
const TYPES: [
  red: number,
  green: number,
  blue: number,
  conifer: number,
  deciduous: number | null,
][] = [
  // 常绿针叶林、落叶针叶林；其中的阔叶树多是桦、杨
  [33, 138, 33, 0.95, 1],
  [152, 204, 49, 0.95, 1],
  // 常绿阔叶林、落叶阔叶林
  [49, 204, 49, 0.03, 0],
  [150, 250, 150, 0.06, 1],
  // 混交林；其中的阔叶树按纬度
  [141, 186, 141, 0.5, null],
];
/** 离得越远，参考价值越小；格 */
const REACH = 12;

/** 某处四周的林型；附近没有注明林型的格子时按纬度估计。pixels 为 RGBA，column、row 为所在的格 */
export function forestTypeAt(
  pixels: Uint8Array,
  size: number,
  [column, row]: [column: number, row: number],
  latitude: number,
): ForestType {
  const usual = usualAt(latitude);
  let [conifers, deciduous, weights] = [0, 0, 0];
  for (let y = Math.max(0, row - REACH); y <= Math.min(size - 1, row + REACH); y++)
    for (let x = Math.max(0, column - REACH); x <= Math.min(size - 1, column + REACH); x++) {
      const at = 4 * (y * size + x);
      const type = TYPES.find(([red, green, blue]) =>
        [red, green, blue].every((value, c) => Math.abs(value - pixels[at + c]) < 3),
      );
      if (!type) continue;
      const weight = 1 / (1 + (x - column) ** 2 + (y - row) ** 2);
      conifers += weight * type[3];
      deciduous += weight * (type[4] ?? usual.deciduous);
      weights += weight;
    }
  if (weights === 0) return usual;
  return {
    conifer: conifers / weights,
    // 热带的落叶林在旱季落叶，南半球的阔叶树多半常绿，都不按北温带的时节
    deciduous: usual.deciduous > 0 ? deciduous / weights : 0,
  };
}

/** 这一带的阔叶树在隆冬都没有叶子，影像中还绿着的是针叶树 */
export const isBareInWinter = (latitude: number) => usualAt(latitude).deciduous === 1;

/** 约数：热带几乎没有针叶树，亚寒带多是针叶林；北纬 28° 以南的阔叶树多半常绿，38° 以北几乎都落叶 */
const usualAt = (latitude: number): ForestType => ({
  conifer: Math.min(0.9, Math.max(0.05, (Math.abs(latitude) / RAD - 25) / 35)),
  deciduous: smoothstep(28, 38, latitude / RAD),
});
