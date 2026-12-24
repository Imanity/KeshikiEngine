import { facingOf, type ModelMesh } from './model-mesh.ts';

/** 贴图上的一个像素，看上去不必小于这么多，弧度：35 mm 镜头铺满 1920 像素宽时约为 1/2000 */
const SHARPNESS = 1 / 2500;
/** 近处看得见的多是墙脚，再清晰也没有细节，米 */
const NEAREST_M = 100;
/** 贴图坐标超出 0–1 不到这么多的，是编码的误差 */
const EDGE = 0.02;

/** 一张贴图中用到的部分，以及需要多清晰 */
export interface PhotoNeed {
  /** 用到的范围：左、上、右、下，0–1 */
  crop: [left: number, top: number, right: number, bottom: number];
  /** 贴图重复排列，不能裁剪 */
  repeats: boolean;
  /** 各处都足够清晰时，所用范围须有这么多像素 */
  pixels: number;
}

/** 没有用到这张贴图时为 null */
export function photoNeed(
  { positions, uvs, features, indices }: ModelMesh,
  isKept: (feature: number) => boolean,
): PhotoNeed | null {
  if (!uvs) return null;
  const crop: PhotoNeed['crop'] = [1, 1, 0, 0];
  let [covered, wanted] = [0, 0];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3);
    if (!isKept(features[a])) continue;
    const { areaM2 } = facingOf(positions, a, b, c);
    const distance = Math.hypot(positions[3 * a], positions[3 * a + 1]);
    wanted += areaM2 / (Math.max(NEAREST_M, distance) * SHARPNESS) ** 2;
    const [ua, va, ub, vb, uc, vc] = [a, b, c].flatMap((k) => [uvs[2 * k], uvs[2 * k + 1]]);
    covered += Math.abs((ub - ua) * (vc - va) - (uc - ua) * (vb - va)) / 2;
    crop[0] = Math.min(crop[0], ua, ub, uc);
    crop[1] = Math.min(crop[1], va, vb, vc);
    crop[2] = Math.max(crop[2], ua, ub, uc);
    crop[3] = Math.max(crop[3], va, vb, vc);
  }
  const repeats = Math.min(crop[0], crop[1]) < -EDGE || Math.max(crop[2], crop[3]) > 1 + EDGE;
  const [left, top, right, bottom] = repeats
    ? [0, 0, 1, 1]
    : crop.map((value) => Math.min(1, Math.max(0, value)));
  const area = (right - left) * (bottom - top);
  if (covered <= 0 || area <= 0) return null;
  return {
    crop: [left, top, right, bottom],
    repeats,
    pixels: (wanted * area) / covered,
  };
}

/** 贴图坐标改为以裁出的范围计 */
export function cropPhoto(uvs: Float32Array, [left, top, right, bottom]: PhotoNeed['crop']) {
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = (uvs[i] - left) / (right - left);
    uvs[i + 1] = (uvs[i + 1] - top) / (bottom - top);
  }
}
