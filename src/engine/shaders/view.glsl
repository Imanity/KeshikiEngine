uniform vec2 halfExtent;
uniform float k;
uniform mat3 viewBasis;

// 屏幕坐标（0..1）→ 地平坐标系中的视方向
vec3 pixelDirection(vec2 screen) {
  return viewBasis * unproject((screen * 2.0 - 1.0) * halfExtent, k);
}
