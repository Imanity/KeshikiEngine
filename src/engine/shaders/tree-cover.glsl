// 树的哪些像素要画、画多少，只写深度与着色的两遍共用。依赖 terrain
uniform sampler2DArray foliage;
uniform float mirrorRise;
/** 刚载入时逐渐显现，0–1 */
uniform float grown;
in vec3 spot;
in vec3 texel;
flat in float share;

/**
 * 贴图每缩小一半，不透明度加浓多少。近处的树有许多层枝叶，前面半透明的一层会挡住后面的，
 * 须加浓才与画像一致；画像已是各层合在一起的结果。数值由 trees.gl.test.ts 求得
 */
#ifdef MESH
const float DENSER = 0.4;
#else
const float DENSER = 0.03;
#endif
/** 贴图取得比照常缩小的精细几级。只有名木用到，见 lone-trees-layer.ts */
#ifndef FINER
#define FINER 0.0
#endif

/** 逐像素交错的数值，0–1，见 building-seen.glsl */
float interleaved(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}

/** 叶或枝、亮度、远近，与这个像素被盖住的比例；没有盖住的在此丢弃 */
vec4 foliageSeen() {
  float turn = interleaved(gl_FragCoord.xy);
#ifdef MESH
  if (turn >= share) discard;
#else
  if (turn < share) discard;
#endif
  // 正对视线背后的三角形，投影后翻转过来，会盖住整个画面
  vec3 direction = normalize(vec3(spot.xy, spot.z + mirrorRise));
  if (-(viewMatrix * vec4(direction, 0.0)).z < FARTHEST_COSINE) discard;
  if (mirrorRise > 0.0 && spot.z + dot(spot.xy, spot.xy) * CURVE < -0.5 * mirrorRise) discard;

  vec2 across = dFdx(texel.xy) * PORTRAIT_SIZE;
  vec2 along = dFdy(texel.xy) * PORTRAIT_SIZE;
  vec4 seen = vec4(0.0, 0.6, 0.5, 1.0);
  // 树干以 −1 标记。贴图的边缘经多重采样外推，会略小于 0，不能当作树干
  if (texel.x > -0.5) {
    seen = texture(foliage, texel, -FINER);
    // 放大时把叶缘收成约一个像素宽
    float shrunk = 0.5 * log2(max(1e-6, max(dot(across, across), dot(along, along)))) - FINER;
    float sharp = 0.5 + (seen.a - 0.5) / max(fwidth(seen.a), 1e-3);
    seen.a = mix(clamp(sharp, 0.0, 1.0), min(1.0, seen.a * (1.0 + DENSER * max(0.0, shrunk))), smoothstep(-0.5, 0.5, shrunk));
  }
  seen.a *= grown;
  // 倒影没有多重采样，只有画与不画
  if (seen.a < (mirrorRise > 0.0 ? 0.5 : 0.06)) discard;
  return seen;
}
