// 某个光源的散射光查找表：横轴为相对方位 0–180°，纵轴为高度的平方根
uniform float altitude; // 机位海拔，km
uniform float sinSource;
uniform float turn; // 相对方位的转向；日食时天空左右不对称，两侧各画一幅
uniform float strength; // 光源照度 × 曝光；先乘曝光，半精度浮点才装得下从正午到深夜的亮度

/** 日食，见 core/photometry/moon-shadow.ts。方向以太阳所在的方位为 y 轴 */
uniform bool eclipsed;
uniform vec3 moonOffset;
uniform vec3 sunAxis;
uniform float moonDistance; // km
/** 日月圆心的距离：近于 x 时遮得最多，远于 y 时不再相交 */
uniform vec2 contactRange;
uniform float sunlightProfile[PROFILE_SIZE];

in vec2 screen;
layout(location = 0) out vec4 smoothLight;
layout(location = 1) out vec4 aerosolLight;

// 半精度浮点的上限为 65504
const float MAX_VALUE = 6e4;

// 沿视线前进 distance 千米处的日光与未食时之比
float sunlightAt(vec3 view, float distance) {
  vec3 drift = (dot(view, sunAxis) * sunAxis - view) / moonDistance;
  float separation = length(moonOffset + distance * drift);
  float root = sqrt(clamp((separation - contactRange.x) / (contactRange.y - contactRange.x), 0.0, 1.0));
  float position = root * float(PROFILE_SIZE - 1);
  int index = min(PROFILE_SIZE - 2, int(position));
  float left = mix(sunlightProfile[index], sunlightProfile[index + 1], position - float(index));
  return left * left * left;
}

// 与 core/photometry/light-path.ts 的 scatterAlong 一致。
// view 不低于地平线，以光源所在的方位为 y 轴；光源照度取 1
void scatterAlong(float altitude, vec3 view, float sinSource, float cosAngle, out vec3 smoothLight, out vec3 aerosolLight) {
  float sinView = view.z;
  float r = EARTH + altitude;
  float pathLength = distanceToTop(r, sinView);
  float phase = 3.0 / (16.0 * PI) * (1.0 + cosAngle * cosAngle);
  vec3 through = vec3(1.0);
  smoothLight = vec3(0.0);
  aerosolLight = vec3(0.0);
  float start = 0.0;
  for (int i = 1; i <= VIEW_STEPS; i++) {
    float t = float(i) / float(VIEW_STEPS);
    float end = pathLength * t * t;
    float s = 0.5 * (start + end);
    float ds = end - start;
    start = end;
    // 高度由平方差求得，单精度下才足够准确
    float gain = s * s + 2.0 * r * s * sinView;
    float radius = sqrt(r * r + gain);
    float height = altitude + gain / (radius + r);
    float muSource = (r * sinSource + s * cosAngle) / radius;
    vec3 byRayleigh = RAYLEIGH * exp(-height / RAYLEIGH_SCALE);
    vec3 aerosolExtinction = AEROSOL * aerosolScale * exp(-height / AEROSOL_SCALE);
    vec3 byAerosol = aerosolExtinction * AEROSOL_ALBEDO;
    vec3 extinction = byRayleigh + aerosolExtinction
      + OZONE * max(0.0, 1.0 - abs(height - OZONE_CENTER) / OZONE_HALF_WIDTH);
    vec3 passed = exp(-extinction * ds);
    // 稀薄处 1 − e^(−x) 会丢失精度，改用级数
    vec3 depth = extinction * ds;
    vec3 weight = through * ds * mix((1.0 - passed) / max(depth, 1e-9), 1.0 - 0.5 * depth, lessThan(depth, vec3(1e-3)));
    vec3 light = directLight(radius, muSource);
    float direct = eclipsed ? sunlightAt(view, s) : 1.0;
    float reaching = direct + (1.0 - direct) * LIGHT_FROM_OUTSIDE;
    smoothLight += weight * reaching * (light * byRayleigh * phase + multipleLight(height, muSource) * (byRayleigh + byAerosol));
    aerosolLight += weight * direct * light * byAerosol;
    through *= passed;
  }
}

void main() {
  vec2 cell = (screen * vec2(SKY_VIEW_SIZE) - 0.5) / vec2(SKY_VIEW_SIZE - 1);
  float relative = cell.x * PI;
  float elevation = cell.y * cell.y * 0.5 * PI;
  float cosAngle = sin(elevation) * sinSource + cos(elevation) * sqrt(max(0.0, 1.0 - sinSource * sinSource)) * cos(relative);
  vec3 view = vec3(turn * cos(elevation) * sin(relative), cos(elevation) * cos(relative), sin(elevation));
  vec3 smoothPart;
  vec3 aerosolPart;
  scatterAlong(altitude, view, sinSource, cosAngle, smoothPart, aerosolPart);
  smoothLight = vec4(min(vec3(MAX_VALUE), smoothPart * strength), 1.0);
  aerosolLight = vec4(min(vec3(MAX_VALUE), aerosolPart * strength), 1.0);
}
