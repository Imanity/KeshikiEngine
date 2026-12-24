import { type MapWindow, toPixel } from '../terrain/mercator.ts';

/** 某处被水覆盖的比例，0–255；取覆盖此处的最细一级，都不覆盖时为 0 */
export function waterCoverAt(
  { cover, windows }: { cover: Uint8Array[]; windows: MapWindow[] },
  latitude: number,
  longitude: number,
) {
  for (const [i, { zoom, left, top, size }] of windows.entries()) {
    const [x, y] = toPixel(latitude, longitude, zoom);
    const [column, row] = [Math.floor(x) - left, Math.floor(y) - top];
    if (column >= 0 && row >= 0 && column < size && row < size)
      return cover[i][row * size + column];
  }
  return 0;
}
