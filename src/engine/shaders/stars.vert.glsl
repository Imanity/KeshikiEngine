in vec3 direction;
in vec3 illuminance;

uniform float weight;
uniform float pixelAngle;
uniform float spread;
uniform vec2 viewport;
/** 肉眼模式：隐去低于视觉阈值的星 */
uniform bool eye;
/** 闪烁幅度，0 为不闪；seconds 为动画时间 */
uniform float twinkle;
uniform float seconds;

out vec2 offset;
out vec3 peak;

const float VISIBLE = 0.002;
// 轮廓尺度的倍数；最亮的星在长曝光下也不致露出边界
const float MAX_RADIUS = 128.0;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

// 与 core/photometry/vision.ts 一致
float thresholdIlluminance(float background) {
  float root = sqrt(background);
  float quarter = sqrt(root);
  float dim = 6.505e-4 * quarter - 8.461e-4 * root;
  float bright = 1.772e-4 * quarter + 7.167e-5 * root;
  float amount = background < 7.08e-2 ? dim : bright;
  return FIELD_FACTOR * amount * amount;
}

float scintillation(vec3 apparent) {
  // 每颗星一个固定相位，多个频率叠加后不显规律
  float phase = fract(sin(dot(direction, vec3(127.1, 311.7, 74.7))) * 43758.5453) * 6.2832;
  float wave = sin(seconds * 23.0 + phase) + sin(seconds * 37.0 + phase * 3.0) + sin(seconds * 53.0 + phase * 7.0);
  return max(0.0, 1.0 + min(0.6, twinkle * airmass(abs(apparent.z))) * wave / 1.5);
}

void main() {
  vec3 apparent = toApparent(direction);
  vec3 received = illuminance * transmittance(abs(apparent.z));
  float shown = weight;
  float width = max(spread, SEEING / pixelAngle);
  if (eye) {
    float background = dot(LUMA, exposedSky(apparent)) / exposure + STARLIGHT;
    shown *= smoothstep(0.8, 2.0, dot(LUMA, received) / thresholdIlluminance(background));
  }
  if (twinkle > 0.0) shown *= scintillation(apparent);
  // Moffat 轮廓（β = 2.5），总能量守恒；亮星因此自然变大并过曝
  peak = received * exposure * shown / (pixelAngle * pixelAngle) * 1.5 / (PI * width * width);
  float brightest = max(peak.r, max(peak.g, peak.b));
  vec4 center = projectionMatrix * modelViewMatrix * vec4(apparent, 1.0);
  if (brightest < VISIBLE || center.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float radius = min(MAX_RADIUS, sqrt(pow(brightest / VISIBLE, 0.4) - 1.0)) * width;
  offset = position.xy * radius / width;
  gl_Position = center + vec4(position.xy * radius * 2.0 / viewport * center.w, 0.0, 0.0);
}
