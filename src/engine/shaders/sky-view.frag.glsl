// 某个光源的散射光查找表：横轴为相对方位 0–180°，纵轴为高度的平方根
uniform float altitude; // 机位海拔，km
uniform float sinSource;
uniform float strength; // 光源照度 × 曝光；先乘曝光，半精度浮点才装得下从正午到深夜的亮度

in vec2 screen;
layout(location = 0) out vec4 smoothLight;
layout(location = 1) out vec4 aerosolLight;

// 半精度浮点的上限为 65504
const float MAX_VALUE = 6e4;

void main() {
  vec2 cell = (screen * vec2(SKY_VIEW_SIZE) - 0.5) / vec2(SKY_VIEW_SIZE - 1);
  float relative = cell.x * PI;
  float elevation = cell.y * cell.y * 0.5 * PI;
  float cosAngle = sin(elevation) * sinSource + cos(elevation) * sqrt(max(0.0, 1.0 - sinSource * sinSource)) * cos(relative);
  vec3 smoothPart;
  vec3 aerosolPart;
  scatterAlong(altitude, sin(elevation), sinSource, cosAngle, smoothPart, aerosolPart);
  smoothLight = vec4(min(vec3(MAX_VALUE), smoothPart * strength), 1.0);
  aerosolLight = vec4(min(vec3(MAX_VALUE), aerosolPart * strength), 1.0);
}
