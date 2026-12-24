// 与 core/optics/projection.ts 的 unproject 一致：平面坐标 → 视空间方向
vec3 unproject(vec2 p, float k) {
  float r2 = dot(p, p);
  float t = (k + sqrt(1.0 + r2 * (1.0 - k * k))) / (1.0 + r2);
  return vec3(p * t, t - k);
}
