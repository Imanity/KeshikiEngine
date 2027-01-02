// 单独建模的名木，形体为实际的大小。依赖 placed；输出与 tree-seen.vert.glsl 的 MESH 相同
uniform float mirrorRise;
uniform float pixelAngle;
/** 树脚相对眼睛的位置，米 */
uniform vec3 root;
/** 树高、树冠的半径，米；由多高处开始有枝叶，以树高为 1 */
uniform vec3 crown;
/** 树冠的中轴相对树脚的位置，米 */
uniform vec2 axis;
uniform vec3 leafAlbedo;
uniform vec3 barkAlbedo;
/** 多少枝头有叶子，0–1 */
uniform float leafing;

in float shade;

out vec3 spot;
out vec3 texel;
out vec3 inside;
out vec3 facing;
out float bright;
flat out vec3 leafColor;
flat out vec3 barkColor;
flat out vec4 build;
flat out float share;

/** 细枝不足一个像素宽时会断成点线，因此稍稍加粗：至多加这么多像素、这么多米 */
const float WIDER_PIXELS = 0.3;
const float WIDEST_M = 0.006;
/** 叶子之间的小枝照不到多少光 */
const float AMONG_LEAVES = 0.45;

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  // 同一片枝叶的四个角法线相同，因此一同长叶、落叶。细枝已在形体之中，落了叶便什么也不画
  float lot = fract(dot(normal, vec3(37.3, 91.7, 53.9)));
  if (uv.x > -0.5 && lot >= leafing) return;
  spot = root + position;
  texel = vec3(uv, SPRIG);
  bool isLimb = uv.x < -0.5;
  if (isLimb) spot += normal * min(WIDER_PIXELS * pixelAngle * length(spot), WIDEST_M);
#ifdef CASTING
  gl_Position = projectionMatrix * viewMatrix * vec4(spot, 1.0);
#else
  inside = vec3((position.xy - axis) / crown.y, position.z / crown.x);
  facing = normal;
  bright = shade;
  // 各枝的叶色略有深浅
  leafColor = leafAlbedo * mix(0.75, 1.25, fract(lot * 17.0));
  barkColor = barkAlbedo * (isLimb ? 1.0 : AMONG_LEAVES);
  build = vec4(crown, 0.0);
  share = 1.0;
  gl_Position = placed(vec3(spot.xy, spot.z + mirrorRise));
#endif
}
