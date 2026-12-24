// 日月与天空照到地面、水面与建筑上的光，以及其间的空气。依赖 sky-brightness、scattering 与 terrain
uniform vec3 haze;
uniform vec2 clearance;
/** 日、月在大气外的照度，lx，以及穿过云层后剩余的比例 */
uniform vec2 beamIlluminance;
uniform vec2 beamPassed;
uniform float siteAltitude;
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
/** 建筑的影子，各幅由近到远并排放置，见 building-shadows.ts */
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

/** 某处没有被建筑挡住光的比例；spot 为相对眼睛的东、北、上，米 */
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

/** 日或月到达某处的直射光，以垂直于光线的照度计；radius 为影子边缘过渡的角度 */
vec3 beamTo(vec3 direction, float illuminance, vec2 offset, float height, float radius) {
  // 白天的月光可以忽略，不必计算投影
  if (illuminance < 1e-3 * skylight.g) return vec3(0.0);
  // 高处的空气稀薄，地平线也更低：日出前、日落后山顶仍被照亮
  vec3 up = normalize(vec3(offset / EARTH_RADIUS_M, 1.0));
  vec3 light = max(vec3(0.0), directLight(EARTH + siteAltitude + height / 1000.0, dot(up, direction)) * TO_SRGB);
  if (light.r <= 0.0) return vec3(0.0);
  light *= illuminance * (surveyed ? sunlit(offset, height, direction, radius) : 1.0);
  return light * besideBuildings(vec3(offset, height - dot(offset, offset) * CURVE), direction);
}

/** 远处融入多高处的天空，以仰角的正弦计 */
const vec2 AIR_HEIGHT = vec2(0.002, 0.02);

/**
 * 空气透视：远处逐渐融入同方位地平线附近的天空；日月被山挡住时，其间的空气也在阴影里。
 * 紧贴地平线的远楼取它背后的天空：其间的空气只是整条视线的一段，不会比背后更亮。
 */
vec3 throughAir(vec3 light, vec3 direction, float range) {
  float height = clamp(direction.z, AIR_HEIGHT.x, AIR_HEIGHT.y);
  vec3 low = normalize(vec3(direction.xy, height));
  vec3 airlight = mix(exposedSky(low, clearance), dullAir(low), shroud);
  return mix(airlight, light, exp(-haze * range));
}
