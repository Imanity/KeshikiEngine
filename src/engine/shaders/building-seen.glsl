// 建筑的哪些像素要画，只写深度与着色的两遍共用
uniform float mirrorRise;
/** 画出其中的哪些像素，见 building-meshes.ts */
uniform vec2 shown;
in vec3 spot;

/** 逐像素交错的数值，0–1。Jimenez 2014, Next Generation Post Processing in Call of Duty */
float interleaved(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}

/** 看去的方向；不必画的像素在此丢弃 */
vec3 seenAlong() {
  float turn = interleaved(gl_FragCoord.xy);
  if (turn < shown.x || turn >= shown.y) discard;
  // 画倒影时，眼睛在水面以下的对称处
  vec3 direction = normalize(vec3(spot.xy, spot.z + mirrorRise));
  // 地基与桥墩伸到水面以下的部分没有倒影
  if (mirrorRise > 0.0 && spot.z + dot(spot.xy, spot.xy) * CURVE < -0.5 * mirrorRise) discard;
  // 正对视线背后的墙与屋顶，投影后翻转过来，会盖住整个画面
  if (-(viewMatrix * vec4(direction, 0.0)).z < FARTHEST_COSINE) discard;
  return direction;
}
