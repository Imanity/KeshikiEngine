uniform sampler2D map;
uniform float opacity;
uniform float exposure;
uniform float zeroPoint;
uniform float pixelAngle;
/** 底片底色，以 PLATE_LIMIT 为 1 */
uniform sampler2D plate;
/** 影像中的恒星占银河底图亮度的比例 */
uniform sampler2D resolvedShare;
uniform sampler2D milkyWay;
uniform float milkyWayWeight;
uniform sampler2D hAlpha;
uniform vec3 hAlphaResponse;
uniform vec3 haloCenters[MAX_HALOS];
uniform vec3 haloStrengths[MAX_HALOS];
uniform int haloCount;
uniform vec3 ghosts[GHOST_COUNT];

in vec2 texel;
in vec3 j2000;
in vec3 attenuation;
out vec4 color;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
/** 光晕中心的软化半径 1′，避免数值溢出；中心由星点图层表现 */
const float HALO_CORE = 8.46e-8;
/** 星云的局部亮度至多为 Hα 底图预期值的倍数 */
const float NEBULA_CONTRAST = 2.0;

vec3 starHalos(vec3 direction) {
  vec3 halo = vec3(0.0);
  for (int i = 0; i < haloCount; i++) {
    vec3 offset = direction - haloCenters[i];
    halo += haloStrengths[i] / (dot(offset, offset) + HALO_CORE);
  }
  return halo;
}

/** 去掉亮星在镜筒内反射的鬼影，见 core/photometry/dss.ts */
vec3 withoutGhosts(vec3 luminance, vec3 direction) {
  float inside = 0.0;
  for (int i = 0; i < GHOST_COUNT; i++)
    inside = max(inside, 1.0 - smoothstep(0.9, 1.0, distance(direction, ghosts[i]) / GHOST_RADIUS));
  return mix(luminance, min(luminance, vec3(luminance.r)), inside);
}

/**
 * 底片对 Hα 的响应与相机不同，因此去掉影像中的 Hα，由随后叠加的 Hα 底图代替。
 * 底图没有影像清晰，再按影像相对预期亮度的起伏补上细节；底片记录不到的微弱部分没有起伏可用。
 */
vec3 recordedByCamera(vec3 luminance, float rayleighs) {
  float expected = dssNebula(rayleighs);
  float recorded = max(0.0, rayleighs - DSS_H_ALPHA_THRESHOLD);
  // 恒星远亮于星云，故设上限
  float detail = clamp(luminance.r / max(expected, 1e-9), 0.0, NEBULA_CONTRAST);
  return withoutHAlpha(luminance, expected) + (detail - 1.0) * recorded * hAlphaResponse;
}

void main() {
  vec3 direction = normalize(j2000);
  vec3 luminance = (exp(texture(map, texel).rgb * STRETCH) - 1.0) * zeroPoint;
  luminance -= PLATE_LIMIT * skyMapValue(plate, direction, pixelAngle);
  luminance = withoutGhosts(luminance, direction);
  // 影像中已有的星光从随后叠加的银河底图中扣除；此处可以为负，叠加后不会
  luminance -= milkyWayWeight * skyMapValue(resolvedShare, direction, pixelAngle)
    * skyMapLuminance(milkyWay, direction, pixelAngle);
  float rayleighs = hAlphaIntensity(hAlpha, direction, pixelAngle);
  luminance = mix(luminance, recordedByCamera(luminance, rayleighs), min(1.0, milkyWayWeight));
  // 亮星周围的底片已经饱和，只剩灰斑，改按光晕的规律续画
  vec3 halo = starHalos(direction);
  luminance = mix(luminance, halo, smoothstep(HALO_START, HALO_END, dot(LUMA, halo) / zeroPoint));
  color = vec4(luminance * attenuation * exposure, opacity);
}
