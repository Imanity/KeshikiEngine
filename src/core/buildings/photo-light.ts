import { WALL_ALBEDO } from './daylit-walls.ts';
import type { Facade } from './massing.ts';
import { FLAT, facingOf, type ModelMesh } from './model-mesh.ts';

/**
 * 城市模型的贴图由航拍照片裁成，带着拍摄时的日光：向阳的墙比背阴的亮数倍，背阴的还偏蓝。
 * 直接当作反照率，会与此刻的光照重复。同一座城市中各个朝向的墙，平均说来应当差不多，
 * 因此按朝向求出平均颜色，除去它与平均反照率的差别，剩下的便是墙面自身的颜色。
 */

/** 墙面按朝向分为八类，由北起顺时针；末一类为屋顶 */
export const FACES = 9;
const ROOF = FACES - 1;
/** 面积、线性红、绿、蓝 */
const STRIDE = 4;
/** 与平屋顶的默认颜色相当 */
const ROOF_ALBEDO = 0.19;
/** 某个朝向的墙太少时，平均值不可靠，改用全部墙面的，m² */
const LEAST_AREA_M2 = 500;
/** 每个三角形取这几处的颜色，以重心坐标计 */
const SPOTS = [
  [1 / 3, 1 / 3, 1 / 3],
  [2 / 3, 1 / 6, 1 / 6],
  [1 / 6, 2 / 3, 1 / 6],
  [1 / 6, 1 / 6, 2 / 3],
];

/** sRGB 编码 → 线性。IEC 61966-2-1 */
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const value = i / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});

/** 一栋楼的贴图中，各个朝向的面积与颜色之和 */
export type FaceColors = Float64Array;
export const noColors = (): FaceColors => new Float64Array(FACES * STRIDE);

export const faceOf = (east: number, north: number, up: number) =>
  up > FLAT ? ROOF : (Math.round(Math.atan2(east, north) / (Math.PI / 4)) + 8) % 8;

/** 逐栋累计贴图的颜色；pixels 为贴图，RGBA，可以是缩小过的。colorsOf 没有给出的楼略去 */
export function addColors(
  { positions, uvs, features, indices }: ModelMesh,
  { data, width, height }: { data: ArrayLike<number>; width: number; height: number },
  colorsOf: (feature: number) => FaceColors | undefined,
) {
  if (!uvs) return;
  // 超出 0–1 时，贴图重复排列
  const texel = (value: number, size: number) => Math.floor((value - Math.floor(value)) * size);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3);
    const sums = colorsOf(features[a]);
    if (!sums) continue;
    const { normal, areaM2 } = facingOf(positions, a, b, c);
    const face = faceOf(normal[0], normal[1], normal[2]);
    sums[face * STRIDE] += areaM2;
    for (const [p, q, r] of SPOTS) {
      const x = texel(p * uvs[2 * a] + q * uvs[2 * b] + r * uvs[2 * c], width);
      const y = texel(p * uvs[2 * a + 1] + q * uvs[2 * b + 1] + r * uvs[2 * c + 1], height);
      for (let k = 0; k < 3; k++)
        sums[face * STRIDE + 1 + k] +=
          (areaM2 / SPOTS.length) * LINEAR[data[4 * (y * width + x) + k]];
    }
  }
}

const wallAlbedo = (facade: Facade) =>
  facade === 'curtain' ? WALL_ALBEDO.curtain : WALL_ALBEDO.windows;

/** 一座城市中，各个朝向的贴图换算为反照率所乘的系数，逐朝向排列的线性 RGB */
export function photoGains(buildings: { colors: FaceColors; facade: Facade }[]) {
  const sums = noColors();
  const expected = new Float64Array(FACES);
  for (const { colors, facade } of buildings) {
    for (let i = 0; i < sums.length; i++) sums[i] += colors[i];
    for (let face = 0; face < FACES; face++)
      expected[face] += colors[face * STRIDE] * (face === ROOF ? ROOF_ALBEDO : wallAlbedo(facade));
  }
  /** 墙面太少的朝向，以全部墙面代替 */
  const over = (face: number, read: (face: number) => number) =>
    face === ROOF || sums[face * STRIDE] >= LEAST_AREA_M2
      ? read(face)
      : Array.from({ length: ROOF }, (_, each) => read(each)).reduce((a, b) => a + b);
  return Float32Array.from({ length: FACES * 3 }, (_, i) => {
    const face = Math.floor(i / 3);
    const color = over(face, (each) => sums[each * STRIDE + 1 + (i % 3)]);
    return color > 0 ? over(face, (each) => expected[each]) / color : 1;
  });
}

/** 一栋楼的外墙或屋顶的平均反照率；没有贴图时为 null */
export function meanAlbedo(colors: FaceColors, gains: Float32Array, part: 'walls' | 'roof') {
  const [from, to] = part === 'walls' ? [0, ROOF] : [ROOF, FACES];
  let area = 0;
  const color = [0, 0, 0];
  for (let face = from; face < to; face++) {
    area += colors[face * STRIDE];
    for (let k = 0; k < 3; k++) color[k] += colors[face * STRIDE + 1 + k] * gains[face * 3 + k];
  }
  return area > 0 ? color.map((value) => value / area) : null;
}
