uniform vec3 center; // 未计折射的方向，地平坐标系
uniform float angularRadius;
/** 四边形相对圆面半径的大小，给边缘抗锯齿与光环留出空间 */
uniform float extent;

out vec3 right;
out vec3 up;
out vec2 offset;
out float sinAltitude;

void main() {
  right = normalize(vec3(center.y, -center.x, 0.0));
  up = cross(right, center);
  offset = position.xy * extent;
  vec3 direction = normalize(center + tan(angularRadius) * (offset.x * right + offset.y * up));
  // 逐顶点折射，日月贴近地平线时自然变扁
  vec3 apparent = applyRefraction(direction);
  sinAltitude = apparent.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(apparent, 1.0);
}
