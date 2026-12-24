/** 由 from 处的 0 平滑过渡到 to 处的 1，与 GLSL 的同名函数一致 */
export function smoothstep(from: number, to: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}
