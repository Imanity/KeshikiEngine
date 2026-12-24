import type { Corner, Ring } from './outline.ts';

/** 横跨屋脊方向的剖面：位置（−1 到 1）与相对高度，其间为直线 */
type Profile = [across: number, height: number][];

const arc = Array.from({ length: 9 }, (_, i): [number, number] => {
  const across = -1 + i / 4;
  return [across, Math.sqrt(1 - across * across)];
});

/** 沿屋脊方向不变的屋顶，名称取自 OpenStreetMap 的 roof:shape */
const PROFILES: Record<string, Profile> = {
  gabled: [
    [-1, 0],
    [0, 1],
    [1, 0],
  ],
  skillion: [
    [-1, 1],
    [1, 0],
  ],
  saltbox: [
    [-1, 0],
    [-0.3, 1],
    [1, 0],
  ],
  gambrel: [
    [-1, 0],
    [-0.6, 0.65],
    [0, 1],
    [0.6, 0.65],
    [1, 0],
  ],
  butterfly: [
    [-1, 1],
    [0, 0],
    [1, 1],
  ],
  round: arc,
};

/** 向中央收拢的屋顶：由檐口到顶端，各处收进的比例与相对高度 */
const TAPERS: Record<string, Profile> = {
  pyramidal: [
    [0, 0],
    [1, 1],
  ],
  // 收拢到屋脊而不是一点
  hipped: [
    [0, 0],
    [1, 1],
  ],
  mansard: [
    [0, 0],
    [0.3, 0.7],
    [1, 1],
  ],
  dome: Array.from({ length: 9 }, (_, i): [number, number] => {
    const angle = (i / 8) * (Math.PI / 2);
    return [1 - Math.cos(angle), Math.sin(angle)];
  }),
  onion: [
    [0, 0],
    [-0.15, 0.12],
    [-0.15, 0.3],
    [0.1, 0.5],
    [0.6, 0.72],
    [0.88, 0.86],
    [1, 1],
  ],
};
TAPERS.cone = TAPERS.pyramidal;
TAPERS.half_hipped = TAPERS.hipped;
TAPERS['half-hipped'] = TAPERS.hipped;
const WITH_RIDGE = new Set(['hipped', 'half_hipped', 'half-hipped', 'mansard']);

/** 没有标注屋顶高度时：坡顶约合 30°，穹顶为半球 */
const TYPICAL_PITCH = 0.55;

/** 沿屋脊与横跨屋脊的坐标系，由最长的一条边决定朝向 */
export interface Axes {
  center: { x: number; y: number };
  /** 横跨屋脊的单位矢量 */
  across: { x: number; y: number };
  halfWidth: number;
  halfLength: number;
}

interface Orientation {
  /** 坡面朝下的罗盘方位，弧度 */
  direction?: number;
  /** 屋脊沿长边还是短边 */
  orientation?: string;
}

export function axesOf(ring: Ring, { direction, orientation }: Orientation = {}): Axes {
  let longest = { length: 0, x: 1, y: 0 };
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length > longest.length)
      longest = { length, x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  });
  const measure = (x: number, y: number) => {
    const along = ring.map((c) => c.x * x + c.y * y);
    const [low, high] = [Math.min(...along), Math.max(...along)];
    return { middle: (low + high) / 2, half: Math.max(0.01, (high - low) / 2) };
  };
  let across = { x: longest.y, y: -longest.x };
  // 最长的边未必沿着整体的长向
  if (measure(across.x, across.y).half > measure(longest.x, longest.y).half) across = longest;
  if (orientation === 'across') across = { x: across.y, y: -across.x };
  if (direction !== undefined) across = { x: Math.sin(direction), y: Math.cos(direction) };
  const [u, v] = [measure(across.x, across.y), measure(across.y, -across.x)];
  return {
    center: {
      x: u.middle * across.x + v.middle * across.y,
      y: u.middle * across.y - v.middle * across.x,
    },
    across,
    halfWidth: u.half,
    halfLength: v.half,
  };
}

/** 横跨屋脊方向的位置，−1 到 1 */
export const acrossAt = ({ center, across, halfWidth }: Axes, { x, y }: Corner) =>
  ((x - center.x) * across.x + (y - center.y) * across.y) / halfWidth;

export const profileOf = (shape = 'flat') => PROFILES[shape] ?? null;
export const taperOf = (shape = 'flat') => TAPERS[shape] ?? null;

/** 剖面在某处的相对高度 */
export function heightAlong(profile: Profile, across: number) {
  const next = Math.max(
    1,
    profile.findIndex(([end]) => across <= end),
  );
  const [[x0, h0], [x1, h1]] = [profile[next - 1], profile[next]];
  return h0 + ((h1 - h0) * (Math.min(1, Math.max(-1, across)) - x0)) / (x1 - x0);
}

/** 收拢的屋顶上，檐口的一点最终收到哪里：屋脊上最近的一处，或中心 */
export function apexOf(axes: Axes, shape: string, { x, y }: Corner): Corner {
  const { center, across, halfWidth, halfLength } = axes;
  const ridge = WITH_RIDGE.has(shape) ? Math.max(0, halfLength - halfWidth) : 0;
  const along = (x - center.x) * across.y - (y - center.y) * across.x;
  const t = Math.min(ridge, Math.max(-ridge, along));
  return { x: center.x + t * across.y, y: center.y - t * across.x };
}

/** 屋顶部分的高度；整栋楼高 heightM，屋顶不超过其中的一半，尖塔除外 */
export function roofHeight(shape: string, stated: number | undefined, axes: Axes, heightM: number) {
  if (!profileOf(shape) && !taperOf(shape)) return 0;
  if (stated) return Math.min(stated, heightM);
  const typical = shape === 'dome' || shape === 'onion' ? 1 : TYPICAL_PITCH;
  return Math.min(typical * axes.halfWidth, heightM / 2);
}
