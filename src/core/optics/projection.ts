import { combine, cross, dot, normalize, type Vec3 } from '../math/vec3.ts';

/**
 * 全项目唯一的投影：从球心后方 k 处透视单位球。
 * k = 1 为球极投影（浏览），k = 0 为直线投影（取景），中间值连续过渡。
 * 它是线性透视，因此顶点只需普通的透视矩阵，见 engine/sky-camera.ts。
 *
 * 视空间：x 向右，y 向上，z 朝视线方向。平面坐标为 (x, y) / (k + z)。
 */
export const project = ([x, y, z]: Vec3, k: number): [number, number] | null =>
  k + z > 0 ? [x / (k + z), y / (k + z)] : null;

/** 与 shaders/projection.glsl 中的同名函数保持一致，由 projection.gl.test.ts 校验。 */
export const unproject = (px: number, py: number, k: number): Vec3 => {
  const r2 = px * px + py * py;
  const t = (k + Math.sqrt(1 + r2 * (1 - k * k))) / (1 + r2);
  return [px * t, py * t, t - k];
};

/** 视场角对应的平面半宽。 */
export const planeHalfExtent = (fov: number, k: number) =>
  Math.sin(fov / 2) / (k + Math.cos(fov / 2));

/** 平面半宽对应的视场角，planeHalfExtent 的反函数。 */
export const fovOfExtent = (extent: number, k: number) =>
  2 * Math.acos(Math.min(1, unproject(extent, 0, k)[2]));

export interface View {
  /** 视线方向 */
  forward: Vec3;
  /** 画面长边的视场角 */
  fov: number;
  k: number;
  /** 画面绕视线倾斜的角度，从后方看顺时针为正 */
  roll?: number;
}

export interface ViewFrame extends View {
  right: Vec3;
  up: Vec3;
  /** 画面半宽、半高在投影平面上的长度 */
  halfExtent: [number, number];
  /** 画面中心每像素对应的角度 */
  pixelAngle: number;
}

/** 由视线和参考天顶构造正交基；天球从内部看，向北时东在左。 */
export function frameView(
  view: View,
  width: number,
  height: number,
  pole: Vec3 = [0, 0, 1],
): ViewFrame {
  const { forward, fov, k, roll = 0 } = view;
  const level = normalize(cross(forward, pole));
  const right = combine([Math.cos(roll), level], [-Math.sin(roll), cross(level, forward)]);
  const extent = planeHalfExtent(fov, k);
  const long = Math.max(width, height);
  return {
    ...view,
    right,
    up: cross(right, forward),
    halfExtent: [(extent * width) / long, (extent * height) / long],
    pixelAngle: (2 * extent * (1 + k)) / long,
  };
}

export const toViewSpace = (dir: Vec3, f: ViewFrame): Vec3 => [
  dot(dir, f.right),
  dot(dir, f.up),
  dot(dir, f.forward),
];

/** 归一化屏幕坐标（-1..1，y 向上）对应的天空方向。 */
export function ndcToDirection(x: number, y: number, f: ViewFrame): Vec3 {
  const [vx, vy, vz] = unproject(x * f.halfExtent[0], y * f.halfExtent[1], f.k);
  return normalize(combine([vx, f.right], [vy, f.up], [vz, f.forward]));
}

/** 画面四角离中心的最大角距离。 */
export const viewRadius = (f: ViewFrame) => Math.acos(unproject(...f.halfExtent, f.k)[2]);

/** 球是否可能出现在以 forward 为中心、半径 radius 弧度的圆内；center 相对眼睛 */
export function mayShow(forward: Vec3, radius: number, center: Vec3, sizeM: number) {
  const distance = Math.hypot(...center);
  if (distance <= sizeM) return true;
  const apart = Math.acos(Math.min(1, Math.max(-1, dot(forward, center) / distance)));
  return apart <= radius + Math.asin(sizeM / distance);
}
