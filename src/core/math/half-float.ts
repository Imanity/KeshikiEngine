const single = new Float32Array(1);
const bits = new Uint32Array(single.buffer);

/** 单精度 → 半精度浮点的编码。绝对值须小于 65504；小于 6×10⁻⁵ 的记为 0。 */
export function toHalf(value: number) {
  single[0] = value;
  const magnitude = bits[0] & 0x7fffffff;
  if (magnitude < 0x38800000) return 0;
  return ((bits[0] >>> 16) & 0x8000) | ((magnitude - 0x38000000 + 0x1000) >>> 13);
}

export function fromHalf(half: number) {
  if ((half & 0x7c00) === 0) return 0;
  bits[0] = ((half & 0x8000) << 16) | (((half & 0x7fff) << 13) + 0x38000000);
  return single[0];
}
