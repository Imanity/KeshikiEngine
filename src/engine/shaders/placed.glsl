// 有远近之物的顶点着色器共用
/**
 * 相机放在球心后方 k 处，透视单位球面上的点，见 sky-camera.ts。at 为相对眼睛的位置，米。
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
