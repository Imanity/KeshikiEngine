import { combine, dot, type Vec3 } from './vec3.ts';

/** 正交旋转矩阵，按行存放。 */
export type Mat3 = [Vec3, Vec3, Vec3];

export const rotate = ([a, b, c]: Mat3, v: Vec3): Vec3 => [dot(a, v), dot(b, v), dot(c, v)];

/** 先做 b，再做 a */
export const multiply = (a: Mat3, b: Mat3): Mat3 => a.map((row) => rotateInverse(b, row)) as Mat3;

export const transpose = ([a, b, c]: Mat3): Mat3 => [
  [a[0], b[0], c[0]],
  [a[1], b[1], c[1]],
  [a[2], b[2], c[2]],
];

export const rotateInverse = ([a, b, c]: Mat3, v: Vec3): Vec3 =>
  combine([v[0], a], [v[1], b], [v[2], c]);
