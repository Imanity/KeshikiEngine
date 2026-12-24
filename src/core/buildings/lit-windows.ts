import { litGlass } from './lamps.ts';
import { columnAt, type Silhouette } from './silhouette.ts';
import type { WallPatch } from './walls-in-view.ts';

/** 画面中亮着的窗：所占的比例与平均亮度，cd/m²，供测光；localHour 为当地时间 */
export function litWindows(walls: WallPatch[], { curtains }: Silhouette, localHour: number) {
  const [curtain, windows] = [litGlass(localHour, true), litGlass(localHour, false)];
  let [share, light] = [0, 0];
  for (const { azimuth, share: area } of walls) {
    const glass = curtains[columnAt(azimuth)] ? curtain : windows;
    share += area * glass.share;
    light += area * glass.share * glass.luminance;
  }
  return { share, luminance: share > 0 ? light / share : 0 };
}
