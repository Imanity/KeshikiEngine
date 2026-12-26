/**
 * 计算极光的几种光在各类相机与肉眼中等效的亮度，即 src/core/aurora/emission.ts 中的常数。
 *
 * 各谱线与谱带的强度取自 Dempsey 等 2005（PASA 22, 91，doi:10.1071/AS04036）表 2–8，
 * 原出处为 Vallance Jones 1974；均以绿线（557.7 nm）为 100 kR 计。
 */
import type { Vec3 } from '../src/core/math/vec3.ts';
import { luminanceOf } from '../src/core/photometry/units.ts';
import {
  integrate,
  LUMINOUS_EFFICACY,
  loadCameras,
  rayleigh,
  response,
  typical,
  white,
} from './line-response.ts';

type Line = [nm: number, kR: number];

/** 氮与氧的分子谱带：N₂ 第一正带、N₂⁺ 第一负带与 Meinel 带、O₂⁺ 第一负带、O₂ 大气带，略去弱于 0.2 kR 的 */
const MOLECULES: Line[] = [
  ...([
    [575.5, 0.21],
    [580.4, 0.43],
    [585.5, 0.75],
    [590.6, 1.28],
    [595.9, 1.8],
    [601.4, 2.36],
    [606.9, 2.27],
    [612.7, 1.76],
    [618.7, 0.75],
    [625.3, 0.29],
    [632.3, 0.81],
    [639.5, 2.14],
    [646.8, 4.52],
    [654.5, 8.93],
    [662.4, 13.5],
    [670.5, 18.2],
    [678.9, 17.5],
    [687.5, 8.8],
    [706, 0.27],
    [716.5, 2.24],
  ] as Line[]),
  ...([
    [423.6, 3.87],
    [427.8, 30],
    [465.2, 1.34],
    [470.9, 6.04],
    [514.9, 0.32],
    [522.8, 0.99],
  ] as Line[]),
  ...([
    [552.9, 0.33],
    [567.1, 0.46],
    [581.9, 0.37],
    [597.4, 0.22],
    [612.3, 2.11],
    [628.5, 2.43],
    [645.5, 1.55],
    [663.3, 0.74],
    [681.9, 0.29],
    [687.3, 14.22],
    [706.4, 10.5],
  ] as Line[]),
  ...([
    [498.7, 0.2],
    [525.2, 0.9],
    [527.4, 1.88],
    [557.3, 1.08],
    [560.8, 5.9],
    [585.7, 0.23],
    [590, 0.65],
    [594.7, 0.23],
    [599.9, 3.98],
    [632.1, 0.38],
    [638.9, 3.47],
    [673.5, 0.86],
    [682.2, 1.9],
  ] as Line[]),
  ...([
    [637.1, 0.38],
    [645.7, 0.29],
    [654.8, 0.56],
    [688.2, 1.66],
    [697, 1.93],
    [706, 6.09],
  ] as Line[]),
];
/** 每 1 R；红线的两条出自同一能级，强度约 3∶1，文献中的红线只指较强的一条 */
const KINDS: Record<string, Line[]> = {
  绿线: [[557.7, 1]],
  红线: [
    [630, 1],
    [636.4, 1 / 3],
  ],
  分子谱带: MOLECULES.map(([nm, kR]) => [nm, kR / 100]),
};

/** CIE 1931 颜色匹配函数的解析近似，Wyman 等 2013（JCGT 2(2)）式 4 */
function matching(nm: number): Vec3 {
  const lobe = (peak: number, below: number, above: number) =>
    Math.exp(-0.5 * ((nm - peak) / (nm < peak ? below : above)) ** 2);
  return [
    1.056 * lobe(599.8, 37.9, 31) + 0.362 * lobe(442, 16, 26.7) - 0.065 * lobe(501.1, 20.4, 26.2),
    0.821 * lobe(568.8, 46.9, 40.5) + 0.286 * lobe(530.9, 16.3, 31.1),
    1.217 * lobe(437, 11.8, 36) + 0.681 * lobe(459, 26, 13.8),
  ];
}

const toRgb = ([x, y, z]: Vec3): Vec3 => [
  3.2406 * x - 1.5372 * y - 0.4986 * z,
  -0.9689 * x + 1.8758 * y + 0.0415 * z,
  0.0557 * x - 0.204 * y + 1.057 * z,
];
const inGamut = (rgb: Vec3) => rgb.map((channel) => Math.max(0, channel)) as Vec3;

/** 眼中的颜色；超出 sRGB 范围的通道取 0，亮度不变 */
function seen(lines: Line[]): Vec3 {
  const xyz = [0, 1, 2].map((i) =>
    lines.reduce((sum, [nm, n]) => sum + n * LUMINOUS_EFFICACY * rayleigh(nm) * matching(nm)[i], 0),
  ) as Vec3;
  const rgb = inGamut(toRgb(xyz));
  const scale = xyz[1] / luminanceOf(rgb);
  return rgb.map((channel) => channel * scale) as Vec3;
}

/** 用来求色彩矩阵的一组物体：反射率为各处宽窄不一的隆起，外加白色 */
const PATCHES = [
  () => 1,
  ...[420, 460, 500, 540, 580, 620, 660].flatMap((peak) =>
    [25, 50, 90].map((width) => (nm: number) => Math.exp(-0.5 * ((nm - peak) / width) ** 2)),
  ),
];
/** 白色须仍是白色 */
const weightOf = (patch: number) => (patch === 0 ? 100 : 1);

/** 解 a·x = b，a 为 3×3 对称矩阵 */
function solve(a: number[][], b: number[]) {
  const det = ([p, q, r]: number[][]) =>
    p[0] * (q[1] * r[2] - q[2] * r[1]) -
    p[1] * (q[0] * r[2] - q[2] * r[0]) +
    p[2] * (q[0] * r[1] - q[1] * r[0]);
  return [0, 1, 2].map(
    (i) => det(a.map((row, k) => row.map((v, j) => (j === i ? b[k] : v)))) / det(a),
  );
}

/**
 * 相机把三个通道的读数换算成 sRGB 的矩阵：使日光下这组物体的颜色最接近眼中的样子。
 * 单色光因此比传感器的原始读数更饱和。
 */
function colorMatrix(curves: number[][]) {
  const raw = PATCHES.map((patch) =>
    curves.map((curve) => {
      const light = integrate((nm, i) => curve[i] * white(nm) * patch(nm));
      return light / integrate((nm, i) => curve[i] * white(nm));
    }),
  );
  const target = PATCHES.map((patch) =>
    toRgb(
      [0, 1, 2].map((c) =>
        integrate((nm) => LUMINOUS_EFFICACY * white(nm) * patch(nm) * matching(nm)[c]),
      ) as Vec3,
    ),
  );
  const sum = (f: (i: number) => number) =>
    PATCHES.reduce((total, _, i) => total + weightOf(i) * f(i), 0);
  const normal = [0, 1, 2].map((j) => [0, 1, 2].map((k) => sum((i) => raw[i][j] * raw[i][k])));
  return [0, 1, 2].map((c) =>
    solve(
      normal,
      [0, 1, 2].map((j) => sum((i) => raw[i][j] * target[i][c])),
    ),
  );
}

function photographed(group: number[][][], lines: Line[]): Vec3 {
  const colors = group.map((curves) => {
    const raw = curves.map((curve) =>
      lines.reduce((sum, [nm, n]) => sum + n * response(curve, nm), 0),
    );
    return colorMatrix(curves).map((row) => row.reduce((sum, m, i) => sum + m * raw[i], 0));
  });
  return inGamut(typical(colors) as Vec3);
}

const { stock, modified } = await loadCameras();
console.log('普通相机的色彩矩阵，逐元素取中位数');
const matrices = stock.map(colorMatrix);
for (const row of [0, 1, 2])
  console.log(
    `  ${typical(matrices.map((m) => m[row]))
      .map((v) => v.toFixed(2))
      .join('，')}`,
  );

const print = (label: string, values: number[]) =>
  console.log(
    `  ${label.padEnd(8)}${values.map((v) => (v * 1e7).toFixed(3)).join('，')}（×10⁻⁷），亮度 ${(luminanceOf(values as Vec3) * 1e7).toFixed(3)}`,
  );
for (const [kind, lines] of Object.entries(KINDS)) {
  console.log(`${kind}：每 1 R 等效的亮度，线性 RGB，cd/m²`);
  print('普通相机', photographed(stock, lines));
  print('改机', photographed(modified, lines));
  print('肉眼', seen(lines));
}
