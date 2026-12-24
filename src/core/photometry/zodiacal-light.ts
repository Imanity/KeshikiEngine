import { surfaceBrightnessToLuminance } from './units.ts';

/**
 * 黄道光亮度，Leinert 等 1998（A&AS 127, 1）表 17，波长 500 nm，
 * 单位 10⁻⁸ W·m⁻²·sr⁻¹·µm⁻¹。行为与太阳的黄经差，列为黄纬。
 */
export const ZODIACAL_LONGITUDES = [
  0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180,
];
export const ZODIACAL_LATITUDES = [0, 5, 10, 15, 20, 25, 30, 45, 60, 75, 90];
/** 原表未给出距太阳 15° 以内的值，沿用相邻的最亮值；那里始终淹没在晨昏光里 */
const NEAR_SUN = 11500;
const TABLE = [
  [NEAR_SUN, NEAR_SUN, NEAR_SUN, 3140, 1610, 985, 640, 275, 150, 100, 77],
  [NEAR_SUN, NEAR_SUN, NEAR_SUN, 2940, 1540, 945, 625, 271, 150, 100, 77],
  [NEAR_SUN, NEAR_SUN, 4740, 2470, 1370, 865, 590, 264, 148, 100, 77],
  [11500, 6780, 3440, 1860, 1110, 755, 525, 251, 146, 100, 77],
  [6400, 4480, 2410, 1410, 910, 635, 454, 237, 141, 99, 77],
  [3840, 2830, 1730, 1100, 749, 545, 410, 223, 136, 97, 77],
  [2480, 1870, 1220, 845, 615, 467, 365, 207, 131, 95, 77],
  [1650, 1270, 910, 680, 510, 397, 320, 193, 125, 93, 77],
  [1180, 940, 700, 530, 416, 338, 282, 179, 120, 92, 77],
  [910, 730, 555, 442, 356, 292, 250, 166, 116, 90, 77],
  [505, 442, 352, 292, 243, 209, 183, 134, 104, 86, 77],
  [338, 317, 269, 227, 196, 172, 151, 116, 93, 82, 77],
  [259, 251, 225, 193, 166, 147, 132, 104, 86, 79, 77],
  [212, 210, 197, 170, 150, 133, 119, 96, 82, 77, 77],
  [188, 186, 177, 154, 138, 125, 113, 90, 77, 74, 77],
  [179, 178, 166, 147, 134, 122, 110, 90, 77, 73, 77],
  [179, 178, 165, 148, 137, 127, 116, 96, 79, 72, 77],
  [196, 192, 179, 165, 151, 141, 131, 104, 82, 72, 77],
  [230, 212, 195, 178, 163, 148, 134, 105, 83, 72, 77],
];

/** 1 S10⊙ 即每平方度一颗 10 等的太阳型恒星，在 500 nm 处等于 1.28 个原表单位 */
const S10 = surfaceBrightnessToLuminance(10 + 2.5 * Math.log10(3600 ** 2));
const TO_LUMINANCE = S10 / 1.28;

/** 按行展开，cd/m² */
export const ZODIACAL_LUMINANCE = TABLE.flat().map((value) => value * TO_LUMINANCE);

/** 值在不等距刻度上的位置，可以是小数 */
function position(scale: number[], value: number) {
  const next = scale.findIndex((mark) => mark >= value);
  if (next <= 0) return next === 0 ? 0 : scale.length - 1;
  return next - (scale[next] - value) / (scale[next] - scale[next - 1]);
}

/** 大气外的黄道光亮度；参数为与太阳的黄经差和黄纬，单位度，取绝对值。 */
export function zodiacalLight(longitude: number, latitude: number) {
  const columns = ZODIACAL_LATITUDES.length;
  const [row, column] = [
    position(ZODIACAL_LONGITUDES, Math.abs(longitude)),
    position(ZODIACAL_LATITUDES, Math.abs(latitude)),
  ];
  const [r, c] = [
    Math.min(ZODIACAL_LONGITUDES.length - 2, Math.floor(row)),
    Math.min(columns - 2, Math.floor(column)),
  ];
  const at = (i: number, j: number) => Math.log(ZODIACAL_LUMINANCE[i * columns + j]);
  const [fr, fc] = [row - r, column - c];
  return Math.exp(
    (1 - fr) * ((1 - fc) * at(r, c) + fc * at(r, c + 1)) +
      fr * ((1 - fc) * at(r + 1, c) + fc * at(r + 1, c + 1)),
  );
}
