// 与 core/photometry/table.ts 一致。手动双线性插值：浮点纹理的硬件插值并非所有设备都支持
vec4 sampleTable(sampler2D table, vec2 uv) {
  ivec2 size = textureSize(table, 0);
  vec2 position = clamp(uv, 0.0, 1.0) * vec2(size - 1);
  ivec2 cell = min(ivec2(position), size - 2);
  vec2 f = position - vec2(cell);
  vec4 low = mix(texelFetch(table, cell, 0), texelFetch(table, cell + ivec2(1, 0), 0), f.x);
  vec4 high = mix(texelFetch(table, cell + ivec2(0, 1), 0), texelFetch(table, cell + ivec2(1, 1), 0), f.x);
  return mix(low, high, f.y);
}
