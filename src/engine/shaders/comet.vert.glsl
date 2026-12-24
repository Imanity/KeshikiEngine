/** 单位立体角内的照度，lx/sr；乘以轮廓即为亮度 */
in float density;
in vec3 tint;
/** 0 为彗发，1 为彗尾 */
in float tail;

out vec2 across;
out vec3 light;
out float isTail;

uniform float exposure;

void main() {
  vec3 apparent = toApparent(position);
  across = uv;
  isTail = tail;
  light = density * tint * transmittance(abs(apparent.z)) * exposure;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(apparent, 1.0);
}
