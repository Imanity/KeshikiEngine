// 与 core/optics/trace.ts 的 traceOf 一致，由 falls.gl.test.ts 校验
float blurOf(float lens, float pixel) {
  return max(0.0, lens - pixel);
}

/** 痕迹的宽度（mm）与遮住背景的比例；path 为横越视线的路程，pixel 为一个像素在该处的大小，均为 mm */
vec2 traceOf(float size, float path, float lens, float pixel) {
  float width = length(vec3(size, blurOf(lens, pixel), pixel));
  return vec2(width, 0.25 * PI * size * size / (width * (0.25 * PI * width + path)));
}

/** 投影平面上单位面积对应的立体角，由 unproject 求导得出；鱼眼像圈以外为零 */
float solidAnglePerArea(vec2 p, float k) {
  float r2 = dot(p, p);
  float inside = 1.0 + r2 * (1.0 - k * k);
  if (inside <= 0.0) return 0.0;
  float t = (k + sqrt(inside)) / (1.0 + r2);
  return t * t / sqrt(inside);
}
