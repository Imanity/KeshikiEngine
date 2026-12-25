// 建筑的顶点着色器共用。坐标以机位的地面为原点：东、北、上，米
/** 整份建筑相对眼睛的位移，见 building-meshes.ts */
uniform vec3 shift;
uniform float mirrorRise;

/** 相对眼睛的位置 */
out vec3 spot;
out vec3 facing;
/** 反照率与外墙样式 */
flat out vec4 tint;
/** 第几扇窗、第几层 */
out vec2 pane;
/** 层高，米；整栋楼的随机数 */
flat out vec2 traits;
/** 夜间照明的照度，与照到多高以上，见 core/buildings/landmark.ts */
flat out vec4 lamp;

void place(vec3 at) {
  spot = at + shift;
#ifdef CASTING
  gl_Position = projectionMatrix * viewMatrix * vec4(spot, 1.0);
#else
  gl_Position = placed(vec3(spot.xy, spot.z + mirrorRise));
#endif
}
