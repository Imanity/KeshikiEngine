/** 垂直于轨迹所在的大圆，J2000 */
in vec3 pole;
/** 光点扫过每弧度留下的曝光量，lx·s/rad，已计入消光 */
in vec3 dose;

out float across;
out vec3 light;

uniform float exposure;
uniform float pixelAngle;
/** 单张照片的曝光时间，秒 */
uniform float exposureS;

/** 半宽，弧度：镜头与人眼的分辨力约 1′；画面上不窄于一个像素 */
const float HALF_WIDTH = 2.9e-4;
/** ∫ exp(−4.5 t²) dt，−1..1 */
const float ACROSS_INTEGRAL = 0.833;

void main() {
  vec3 apparent = toApparent(position);
  // 每个横截面的两个顶点分属两侧
  across = float(gl_VertexID % 2) * 2.0 - 1.0;
  float halfWidth = max(HALF_WIDTH, 1.2 * pixelAngle);
  light = dose * exposure / (exposureS * ACROSS_INTEGRAL * halfWidth);
  gl_Position = projectionMatrix * modelViewMatrix
    * vec4(apparent + across * halfWidth * (celestial * pole), 1.0);
}
