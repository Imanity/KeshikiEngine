// 三层程序化的云。云量取自预报，形状与位置是示意
uniform float pixelAngle;
/** 三层云的形状，见 core/weather/cloud-noise.ts */
uniform sampler2D cloudNoise;
uniform vec3 cloudCover;
/** 各层云随风移动的距离，km */
uniform vec2 cloudDrift[3];

in vec2 screen;
out vec4 color;

/** 形状贴图铺满的范围，km：低云团块约 3–5 km，中云小块约 1 km，卷云绵延数十千米 */
const vec3 SPAN = vec3(22.0, 30.0, 120.0);
/** 边缘由薄变厚的范围，以云量计；卷云的边缘更柔和 */
const vec3 SOFTNESS = vec3(0.12, 0.15, 0.6);
/** 叠加两层更细的纹理；重复次数须为整数，贴图才能首尾相接 */
const vec2 DETAIL_REPEAT = vec2(5.0, 23.0);
const vec2 DETAIL_STRENGTH = vec2(0.28, 0.13);

/** x 为画面上无法分辨的远处按云量计的份额，y 为光学厚度 */
vec2 cloudShape(int layer, vec3 direction) {
  float cover = cloudCover[layer];
  float distance = cloudDistance(direction.z, cloudRises[layer]);
  vec2 ground = distance * direction.xy;
  vec2 uv = (ground - cloudDrift[layer]) / SPAN[layer];
  float incline = max(0.02, direction.z + distance / (EARTH + siteAltitude));
  float texels = pixelAngle * distance / (sqrt(incline) * SPAN[layer]) * NOISE_SIZE;
  float level = log2(max(1.0, texels));
  float n = textureLod(cloudNoise, uv, level)[layer];
  for (int i = 0; i < 2; i++) {
    float detail = textureLod(cloudNoise, uv * DETAIL_REPEAT[i], level + log2(DETAIL_REPEAT[i]))[layer];
    n += DETAIL_STRENGTH[i] * (detail - 0.5);
  }

  float softness = SOFTNESS[layer];
  float edge = (1.0 - cover) * (1.0 + softness) - softness;
  float density = smoothstep(edge, edge + softness, n);
  float core = clamp((n - 1.0 + cover) / max(0.01, cover), 0.0, 1.0);
  float unresolved = smoothstep(3.0, 7.0, level);
  float thickness = mix(density * (0.2 + 1.6 * core), 1.0, unresolved);
  // 薄到看不见时仍留极小的厚度，避免除以零
  return vec2(mix(1.0, cover, unresolved), max(1e-3, CLOUD_OPTICAL_DEPTH[layer] * thickness));
}

void main() {
  vec3 direction = normalize(pixelDirection(screen));
  direction.z = abs(direction.z);
  vec3 air = airlight(direction, vec2(1.0));
  vec3 light = vec3(0.0);
  float through = 1.0;
  for (int layer = 0; layer < 3; layer++) {
    if (cloudCover[layer] <= 0.0) continue;
    vec2 shape = cloudShape(layer, direction);
    vec4 cloud = cloudLight(layer, shape.y, direction, air);
    light += through * shape.x * cloud.rgb;
    through *= mix(1.0, cloud.a, shape.x);
  }
  color = vec4(min(vec3(6e4), light), through);
}
