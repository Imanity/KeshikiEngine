/** 轮廓上的一点；cut 表示它到下一点的边由切割产生，不是墙 */
export interface Corner {
  x: number;
  y: number;
  cut?: boolean;
}

/** 首尾不重复的闭合轮廓 */
export type Ring = Corner[];

/** 有向面积：逆时针为正 */
export function signedArea(ring: Ring) {
  let sum = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  });
  return sum / 2;
}

/** 使轮廓按指定的方向绕行，边上的 cut 随之移到新的起点 */
export function wind(ring: Ring, counterclockwise: boolean): Ring {
  if (signedArea(ring) > 0 === counterclockwise) return ring;
  const { length } = ring;
  return ring.map((_, i) => {
    const { x, y } = ring[length - 1 - i];
    return { x, y, cut: ring[(2 * length - 2 - i) % length].cut };
  });
}

/** 只留下 depth 不小于 0 的一侧，depth 须是坐标的线性函数。Sutherland–Hodgman 算法 */
export function clip(ring: Ring, depth: (corner: Corner) => number): Ring {
  const result: Ring = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const [da, db] = [depth(a), depth(b)];
    if (da >= 0) result.push(a);
    if (da >= 0 === db >= 0) return;
    const t = da / (da - db);
    // 由内向外时，下一条边沿着切口；由外向内时，仍是原来的边
    const cut = da >= 0 || a.cut;
    result.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), cut });
  });
  return result.length < 3 ? [] : result;
}

/** 裁去瓦片以外的部分：相邻瓦片各带一圈重复的内容，不裁会有两层墙叠在一起 */
export const clipToTile = (ring: Ring, extent: number) =>
  [
    ({ x }: Corner) => x,
    ({ x }: Corner) => extent - x,
    ({ y }: Corner) => y,
    ({ y }: Corner) => extent - y,
  ].reduce(clip, ring);

/** 点是否在轮廓以内 */
export function contains(ring: Ring, x: number, y: number) {
  let inside = false;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) inside = !inside;
  });
  return inside;
}

/** 点到线段的最短距离 */
export function distanceToEdge(a: Corner, b: Corner, x = 0, y = 0) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const along = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(a.x + t * dx - x, a.y + t * dy - y);
}
