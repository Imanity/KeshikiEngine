import { fxy2nest, order2nside, pixcoord2VecNest, tu2fxy, vec2za, za2tu } from 'healpix-ts';
import type { Vec3 } from '../math/vec3.ts';
import { starIlluminance } from '../photometry/star-color.ts';

/**
 * 较暗恒星按 HEALPix 分块存放，每颗 6 字节，块内由亮到暗：
 * 块内位置 2×u16（精度约 0.4″）、V 星等 u8、B−V u8。
 */
export const STAR_TILE_ORDER = 2;
const NSIDE = order2nside(STAR_TILE_ORDER);
const RECORD_BYTES = 6;
const POSITION_STEPS = 65_536;
const MAGNITUDE = { min: 7, step: 0.016 };
const COLOR = { min: -0.4, step: 0.011 };

export interface Star {
  /** J2000 单位向量 */
  direction: Vec3;
  magnitude: number;
  bv: number;
}

export interface StarCatalog {
  count: number;
  /** J2000 单位向量 */
  directions: Float32Array;
  /** 线性 RGB 照度，lx */
  illuminances: Float32Array;
}

const quantize = (value: number, { min, step }: { min: number; step: number }) =>
  Math.min(255, Math.max(0, Math.round((value - min) / step)));

/** 返回恒星所在的块号与编码后的记录。 */
export function encodeStar({ direction, magnitude, bv }: Star) {
  const { z, a } = vec2za(...direction);
  const { t, u } = za2tu(z, a);
  const { f, x, y } = tu2fxy(NSIDE * POSITION_STEPS, t, u);
  const record = new DataView(new ArrayBuffer(RECORD_BYTES));
  record.setUint16(0, x % POSITION_STEPS, true);
  record.setUint16(2, y % POSITION_STEPS, true);
  record.setUint8(4, quantize(magnitude, MAGNITUDE));
  record.setUint8(5, quantize(bv, COLOR));
  const tile = fxy2nest(NSIDE, f, Math.floor(x / POSITION_STEPS), Math.floor(y / POSITION_STEPS));
  return { tile, record: new Uint8Array(record.buffer) };
}

export function decodeStarTile(tile: number, buffer: ArrayBuffer): StarCatalog {
  const view = new DataView(buffer);
  const count = view.byteLength / RECORD_BYTES;
  const directions = new Float32Array(count * 3);
  const illuminances = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const at = i * RECORD_BYTES;
    const [ne, nw] = [view.getUint16(at, true), view.getUint16(at + 2, true)];
    const position = [(ne + 0.5) / POSITION_STEPS, (nw + 0.5) / POSITION_STEPS] as const;
    directions.set(pixcoord2VecNest(NSIDE, tile, ...position), i * 3);
    const magnitude = MAGNITUDE.min + view.getUint8(at + 4) * MAGNITUDE.step;
    const bv = COLOR.min + view.getUint8(at + 5) * COLOR.step;
    illuminances.set(starIlluminance(magnitude, bv), i * 3);
  }
  return { count, directions, illuminances };
}
