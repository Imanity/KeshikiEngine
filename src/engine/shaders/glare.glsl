/**
 * 点光源的光晕，各级之和，与逐级缩小、放大的结果相当，由 bloom.gl.test.ts 校验。
 * offset 为到光源的距离，像素；spread 为光源自身的方差。
 */
float glare(vec2 offset, float spread) {
  float squared = dot(offset, offset);
  float sum = 0.0;
  for (int i = 0; i < BLOOM_LEVELS; i++) {
    float variance = BLOOM_VARIANCE * exp2(2.0 * float(i)) + spread;
    sum += exp(-0.5 * squared / variance) / (2.0 * PI * variance);
  }
  return sum;
}
