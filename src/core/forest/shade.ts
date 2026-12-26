import { dayShare } from '../photometry/exposure.ts';
import { positionIn, toMercator } from '../terrain/mercator.ts';
import type { Forest } from './forest.ts';

/** 密林之中，低处只见得到这么多天空；约数 */
export const UNDER_CANOPY = 0.25;
/** 穿过层层枝叶、散在林中的日光占多少；闭合的林冠约透过百分之几，取其间 */
export const FILTERED = 0.04;
/** 树干与枝叶平均的反照率；树干间还夹着暗处 */
const INTERIOR_ALBEDO = 0.06;

/** 某处四周的林冠有多密，0–1；站在林中的空地上，抬头就能看见天，便为 0 */
export function closenessAt(
  { surface, closeness }: Pick<Forest, 'surface' | 'closeness'>,
  { latitude, longitude }: { latitude: number; longitude: number },
) {
  const [x, y] = positionIn(surface, ...toMercator(latitude, longitude)).map((at) => at - 0.5);
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const { size } = surface;
  if (x0 < 0 || y0 < 0 || x0 >= size - 1 || y0 >= size - 1) return 0;
  const [fx, fy, i] = [x - x0, y - y0, y0 * size + x0];
  return (
    ((1 - fy) * ((1 - fx) * closeness[i] + fx * closeness[i + 1]) +
      fy * ((1 - fx) * closeness[i + size] + fx * closeness[i + size + 1])) /
    255
  );
}

/** 林中也还看得见缝隙里的天空与漏下的阳光，曝光取其间，不完全以暗处为准 */
const INTERIOR_WEIGHT = 0.6;

/**
 * 白天站在林中，测光须顾及四周的树，否则一片漆黑；入夜后仍按天空曝光。
 * share 为树占画面的比例，已计入林冠有多密；sunlight 为日光在水平面上的照度，skylight 为天光的照度，lx；亮度的单位为 cd/m²。
 */
export const meterForest = (share: number, sunlight: number, skylight: number) => ({
  share: INTERIOR_WEIGHT * share * dayShare(skylight),
  luminance: (INTERIOR_ALBEDO * (UNDER_CANOPY * skylight + FILTERED * sunlight)) / Math.PI,
});
