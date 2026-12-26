// 画面中的树。近处直接画枝条与叶片，远处画一块始终朝着眼睛的画像。依赖 placed 与 tree
uniform float mirrorRise;

/** 相对眼睛的位置，米 */
out vec3 spot;
/** 贴图中的位置与层；树干没有贴图，为 −1 */
out vec3 texel;
/** 离树干的水平位置，以树冠的半径为 1；高度以树高为 1 */
out vec3 inside;
/** 枝干的朝向 */
out vec3 facing;
/** 受遮蔽后剩下的亮度 */
out float bright;
flat out vec3 leafColor;
flat out vec3 barkColor;
/** 树高与树冠的半径，米；由多高处开始有枝叶；四周的树占多少 */
flat out vec4 build;
/** 逐个像素地换成另一种画法：近处的树占多少 */
flat out float share;

#ifdef LIT
/** 日、月与路灯照到此处的光，lx。远处的树只在四角计算，已计入山影，不计楼与树的影子 */
out vec3 sunOver;
out vec3 moonOver;
out vec3 lampsOver;
/** 贴着地面时会被身后的坡挡住，由这么高算起 */
const float LIT_FROM = 0.1;
#endif

#ifdef MESH
in float shade;
#else
/** 画像上下各多出一点，与 tree-portrait.vert.glsl 一致 */
const vec2 RISE = vec2(-0.02, 1.08);
#endif

/** 整棵树都在画面以外 */
bool isOutside(Tree tree) {
  vec4 middle = placed(tree.root + vec3(0.0, 0.0, 0.5 * tree.height + mirrorRise));
  // 树冠的宽度不超过树高
  vec2 spare = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * tree.height;
  return any(greaterThan(abs(middle.xy), middle.w + spare));
}

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  Tree tree = treeAt();
  float range = length(tree.root.xy);
  share = meshShare(range);
  leafColor = tree.leaf;
  barkColor = tree.bark;
  build = vec4(tree.height, tree.radius, tree.base, nature.y);
#ifdef MESH
  if (tree.height <= 0.0 || share <= 0.0) return;
  float turn = 6.2832 * nature.w;
  mat2 turned = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  vec3 size = vec3(vec2(tree.height * nature.z), tree.height);
  vec3 at = vec3(turned * position.xy, position.z) * size;
  spot = tree.root + at;
  inside = vec3(at.xy / tree.radius, position.z);
  facing = vec3(turned * normal.xy, normal.z);
  bright = shade;
  // 针叶、阔叶、落光叶子的细枝，次序见 core/forest/sprays.ts
  float layer = tree.crown < 2 ? 0.0 : tree.bare ? 2.0 : 1.0;
  texel = vec3(uv, layer);
#else
  if (tree.height <= 0.0 || share >= 1.0 || isOutside(tree)) return;
  vec2 toward = -tree.root.xy / range;
  vec2 right = vec2(-toward.y, toward.x);
  // 一半的树左右翻转，看上去便多出一倍的样子
  float flip = fract(nature.w * 13.0) < 0.5 ? -1.0 : 1.0;
  float rise = mix(RISE.x, RISE.y, position.y);
  vec2 aside = right * position.x * CROWN_MARGIN;
  spot = tree.root + vec3(aside * tree.radius, rise * tree.height);
  inside = vec3(aside, rise);
  facing = vec3(toward, 0.0);
  bright = 1.0;
  texel = vec3(0.5 + 0.5 * flip * position.x, position.y, portraitAt(tree.crown, tree.look, tree.bare, false));
#endif
#ifdef LIT
  vec3 at = tree.root + vec3(aside * tree.radius, mix(LIT_FROM, 1.0, position.y) * tree.height);
  float height = at.z + dot(at.xy, at.xy) * CURVE;
  vec2 beams = beamIlluminance * beamPassed;
  sunOver = overHills(sunDirection, beams.x, at.xy, height, DISC_RADIUS);
  moonOver = overHills(moonDirection, beams.y, at.xy, height, DISC_RADIUS);
  lampsOver = lampLight(at.xy, mercatorOffset(at.xy), max(range * pixelAngle, 4.0));
#endif
  gl_Position = placed(vec3(spot.xy, spot.z + mirrorRise));
}
