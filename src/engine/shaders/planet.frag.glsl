uniform float exposure;
/** 正对太阳处的亮度，cd/m²，线性 RGB */
uniform vec3 fullLuminance;
uniform float opacity;
uniform vec3 center;
uniform vec3 lightDirection;
/** 自转轴，地平坐标系 */
uniform vec3 pole;
uniform float flattening;
uniform bool ringed;

in vec3 right;
in vec3 up;
in vec2 offset;
in float sinAltitude;
out vec4 color;

/** 土星环各部分的内外半径（以赤道半径为单位）与相对亮度，NASA 土星环资料表 */
float ringBrightness(float radius) {
  if (radius < 1.239 || radius > 2.270) return 0.0;
  if (radius < 1.527) return 0.1; // C 环
  if (radius < 1.951) return 1.0; // B 环
  if (radius < 2.027) return 0.05; // 卡西尼缝
  return 0.6; // A 环
}

const int RING_SAMPLES = 4;

/** 环很扁，一个像素可能跨过几道环，因此在像素内多次取样 */
float ringCoverage(vec3 across) {
  vec3 dx = dFdx(across);
  vec3 dy = dFdy(across);
  float slant = dot(center, pole);
  float sum = 0.0;
  for (int i = 0; i < RING_SAMPLES; i++)
    for (int j = 0; j < RING_SAMPLES; j++) {
      vec2 shift = (vec2(i, j) + 0.5) / float(RING_SAMPLES) - 0.5;
      vec3 at = across + shift.x * dx + shift.y * dy;
      sum += ringBrightness(length(at - dot(at, pole) / slant * center));
    }
  return sum / float(RING_SAMPLES * RING_SAMPLES);
}

void main() {
  vec3 across = offset.x * right + offset.y * up;
  // 沿自转轴拉伸，使扁球变成正球后再求交
  float stretch = 1.0 / (1.0 - flattening) - 1.0;
  vec3 origin = across + stretch * dot(across, pole) * pole;
  vec3 ray = center + stretch * dot(center, pole) * pole;
  float a = dot(ray, ray);
  float b = dot(origin, ray);
  float discriminant = b * b - a * (dot(origin, origin) - 1.0);
  float coverage = clamp(discriminant / fwidth(discriminant) + 0.5, 0.0, 1.0);
  float depth = (-b - sqrt(max(0.0, discriminant))) / a;
  vec3 hit = origin + depth * ray;
  vec3 normal = normalize(hit + stretch * dot(hit, pole) * pole);
  vec4 result = vec4(fullLuminance * max(0.0, dot(normal, lightDirection)), 1.0) * coverage;

  if (ringed) {
    float ring = ringCoverage(across);
    // 环在球体前方，或该处没有球体时可见
    float ringDepth = -dot(across, pole) / dot(center, pole);
    if (ringDepth < depth || coverage < 0.5) result = mix(result, vec4(fullLuminance, 1.0), ring);
  }
  vec3 radiance = result.rgb * transmittance(abs(sinAltitude)) * exposure;
  color = vec4(min(vec3(6e4), radiance), result.a) * opacity;
}
