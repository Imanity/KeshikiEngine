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

/**
 * 相机放在球心后方 k 处，透视单位球面上的点，见 sky-camera.ts。
 * 这里把同一个点放大到实际的距离：画面上的位置不变，而深度可以同地面比较。
 */
vec4 placed(vec3 at) {
  vec4 seen = viewMatrix * vec4(at, length(at));
  float depth = -seen.z;
  return vec4(
    projectionMatrix[0][0] * seen.x,
    projectionMatrix[1][1] * seen.y,
    depth - 2.0 * NEAREST_DEPTH_M,
    depth
  );
}

void place(vec3 at) {
  spot = at + shift;
#ifdef CASTING
  gl_Position = projectionMatrix * viewMatrix * vec4(spot, 1.0);
#else
  gl_Position = placed(vec3(spot.xy, spot.z + mirrorRise));
#endif
}
