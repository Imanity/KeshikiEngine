// 日月与天空照到地面、水面与建筑上的光。依赖 clouds 与 terrain
uniform vec3 haze;
uniform vec2 clearance;
/** 日、月的光穿过云层后剩余的比例 */
uniform vec2 beamPassed;
/** 有没有真实地形；没有时画成平地 */
uniform bool surveyed;
/** 被云遮住的天空的比例 */
uniform float cloudiness;
/** 天光在水平面上的照度，lx */
uniform vec3 skylight;
uniform float pixelAngle;
/** 各处建筑的密集程度，以及它的中心相对机位的位移 */
uniform sampler2D builtUp;
uniform vec2 builtUpCenter;
/** 市区地面上路灯的照度，lx */
uniform vec3 streetLight;
/** 建筑与树的影子，各幅由近到远并排放置，见 shadows.ts */
uniform highp sampler2DShadow buildingShadow;
/** 地面坐标 → 各幅中的位置与深度，均为 0–1 */
uniform mat4 shadowMatrices[SHADOW_MAPS];
/** 投下影子的日或月；没有影子时为零矢量 */
uniform vec3 shadowDirection;

/** 日月的角半径都约为 16′ */
const float DISC_RADIUS = 0.00465;

/** 某处的建筑有多密集，0–1 */
float builtUpAt(vec2 offset) {
  return textureLod(builtUp, 0.5 + 0.5 * (offset - builtUpCenter) / BUILT_UP_SPAN_M, 0.0).r;
}

/** 某处没有被建筑与树挡住光的比例；spot 为相对眼睛的东、北、上，米 */
float besideBuildings(vec3 spot, vec3 toLight) {
  // 日月同时在天上时，只有较亮的一个投下看得出的影子
  if (dot(toLight, shadowDirection) < 0.9999) return 1.0;
  vec3 at;
  float map = -1.0;
  for (int i = SHADOW_MAPS - 1; i >= 0; i--) {
    vec3 within = (shadowMatrices[i] * vec4(spot, 1.0)).xyz;
    if (any(greaterThan(abs(within - 0.5), vec3(0.495)))) continue;
    at = within;
    map = float(i);
  }
  if (map < 0.0) return 1.0;
  vec2 texel = 1.0 / vec2(textureSize(buildingShadow, 0));
  vec2 uv = vec2((at.x + map) / float(SHADOW_MAPS), at.y);
  // 每次取样已由硬件平均四格，错开的四次合起来约为 3×3 格
  return 0.25 * (textureLod(buildingShadow, vec3(uv + vec2(0.75, 0.25) * texel, at.z), 0.0)
    + textureLod(buildingShadow, vec3(uv + vec2(-0.25, 0.75) * texel, at.z), 0.0)
    + textureLod(buildingShadow, vec3(uv + vec2(-0.75, -0.25) * texel, at.z), 0.0)
    + textureLod(buildingShadow, vec3(uv + vec2(0.25, -0.75) * texel, at.z), 0.0));
}

/** 日或月到达某处的直射光，以垂直于光线的照度计，不计影子 */
vec3 unshadowed(vec3 direction, float illuminance, vec2 offset, float height) {
  // 白天的月光可以忽略，不必计算投影
  if (illuminance < 1e-3 * skylight.g) return vec3(0.0);
  // 高处的空气稀薄，地平线也更低：日出前、日落后山顶仍被照亮
  vec3 up = normalize(vec3(offset / EARTH_RADIUS_M, 1.0));
  return illuminance * max(vec3(0.0), directLight(EARTH + siteAltitude + height / 1000.0, dot(up, direction)) * TO_SRGB);
}

/** 同上，计入山的影子；height 为在高程数据中的高度，radius 为影子边缘过渡的角度 */
vec3 overHills(vec3 direction, float illuminance, vec2 offset, float height, float radius) {
  vec3 light = unshadowed(direction, illuminance, offset, height);
  return surveyed && light.r > 0.0 ? light * sunlit(offset, height, direction, radius) : light;
}

/** 再计入树与建筑的影子；spot 为画出的位置，相对眼睛的东、北、上，米 */
vec3 beamOnto(vec3 direction, float illuminance, vec3 spot, float height, float radius) {
  // 沿光线找山要慢得多，已在楼与树的影子里时不必再找
  float open = besideBuildings(spot, direction);
  return open > 0.0 ? open * overHills(direction, illuminance, spot.xy, height, radius) : vec3(0.0);
}

vec3 beamTo(vec3 direction, float illuminance, vec2 offset, float height, float radius) {
  return beamOnto(direction, illuminance, vec3(offset, height - dot(offset, offset) * CURVE), height, radius);
}
