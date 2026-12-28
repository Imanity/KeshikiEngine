/**
 * 贴图取得比照常缩小的精细几级，只有名木用到。小枝之间空当多，照常缩小后处处不到门槛，叶子便没有影子；
 * 取精细一些，落在叶上与空当里的机会各按其面积
 */
#ifndef FINER
#define FINER 0.0
#endif
uniform sampler2DArray foliage;
in vec3 texel;

void main() {
  // 枝干没有贴图，以 −1 标记
  if (texel.x > -0.5 && texture(foliage, texel, -FINER).a < 0.4) discard;
}
