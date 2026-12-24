import { decodeStarTile, type StarCatalog } from '../core/astro/star-tile.ts';
import { fromLonLat } from '../core/math/vec3.ts';
import { starIlluminance } from '../core/photometry/star-color.ts';
import { loadAsset } from './assets.ts';

/** 由 tools/build-stars.ts 生成；每条 12 字节：赤经 f32、赤纬 f32、星等×1000 i16、B−V×1000 i16，按亮度降序。 */
const RECORD_BYTES = 12;

/** 肉眼可见的恒星与部分更暗的恒星，首屏载入。 */
export async function loadStars(): Promise<StarCatalog> {
  const view = new DataView(await (await loadAsset('stars.bin')).arrayBuffer());
  const count = view.byteLength / RECORD_BYTES;
  const directions = new Float32Array(count * 3);
  const illuminances = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const at = i * RECORD_BYTES;
    directions.set(fromLonLat(view.getFloat32(at, true), view.getFloat32(at + 4, true)), i * 3);
    const [magnitude, bv] = [view.getInt16(at + 8, true), view.getInt16(at + 10, true)];
    illuminances.set(starIlluminance(magnitude / 1000, bv / 1000), i * 3);
  }
  return { count, directions, illuminances };
}

/** 暗至 11 等的恒星，由 tools/build-faint-stars.ts 按天区分块生成。 */
export const loadStarTile = async (tile: number, signal: AbortSignal) =>
  decodeStarTile(tile, await (await loadAsset(`stars/${tile}.bin`, signal)).arrayBuffer());
