export type Vec3 = [number, number, number];

export const RAD = Math.PI / 180;

/** 折算到 −π..π */
export const wrapAngle = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export const normalize = (v: Vec3): Vec3 => {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
};

/** Σ wᵢ·vᵢ */
export const combine = (...terms: [weight: number, v: Vec3][]): Vec3 =>
  terms.reduce<Vec3>((s, [w, v]) => [s[0] + w * v[0], s[1] + w * v[1], s[2] + w * v[2]], [0, 0, 0]);

/** 用 atan2 而非 acos，保证小角度下的精度。 */
export const angleBetween = (a: Vec3, b: Vec3) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));

/** 经纬（赤经赤纬、方位高度等）转单位向量。 */
export const fromLonLat = (lon: number, lat: number): Vec3 => [
  Math.cos(lat) * Math.cos(lon),
  Math.cos(lat) * Math.sin(lon),
  Math.sin(lat),
];

export const toLonLat = (v: Vec3): [lon: number, lat: number] => [
  (Math.atan2(v[1], v[0]) + 2 * Math.PI) % (2 * Math.PI),
  Math.atan2(v[2], Math.hypot(v[0], v[1])),
];
