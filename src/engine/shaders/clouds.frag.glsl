// 三层程序化的云。云量取自预报，形状与位置是示意
uniform float pixelAngle;
/** 三层云的形状，见 core/weather/cloud-noise.ts */
uniform sampler2D cloudNoise;
uniform vec3 cloudCover;
/** 视线所及的各层云被灯光照亮的亮度，按阴天计 */
uniform sampler2D overcastGlow;
/** 身在低云之中 */
uniform bool immersed;
/** 各层云随风移动的距离，km */
uniform vec2 cloudDrift[3];
/** 近地面因雨、雪与雾而多出的衰减，1/m */
uniform vec3 mist;

in vec2 screen;
out vec4 color;

/** 形状贴图铺满的范围，km：低云团块约 3–5 km，中云小块约 1 km，卷云绵延数十千米 */
const vec3 SPAN = vec3(22.0, 30.0, 120.0);
/** 边缘由薄变厚的范围，以云量计；卷云的边缘更柔和 */
const vec3 SOFTNESS = vec3(0.12, 0.15, 0.6);
/** 叠加两层更细的纹理；重复次数须为整数，贴图才能首尾相接 */
const vec2 DETAIL_REPEAT = vec2(5.0, 23.0);
const vec2 DETAIL_STRENGTH = vec2(0.28, 0.13);
/** 比这更薄的云看不出来，不必计算受光 */
const float THINNEST = 2e-3;

/** x 为画面上无法分辨的远处按云量计的份额，y 为光学厚度 */
vec2 cloudShape(int layer, vec3 direction) {
  // 四周的云连成一片，看不出形状
  if (layer == 0 && immersed) return vec2(cloudCover.x, cloudDepths.x);
  float cover = cloudCover[layer];
  float distance = cloudDistance(direction.z, cloudRises[layer]);
  vec2 ground = distance * direction.xy;
  vec2 uv = (ground - cloudDrift[layer]) / SPAN[layer];
  float incline = max(0.02, direction.z + distance / (EARTH + siteAltitude));
  float texels = pixelAngle * distance / (sqrt(incline) * SPAN[layer]) * NOISE_SIZE;
  float level = log2(max(1.0, texels));
  float n = textureLod(cloudNoise, uv, level)[layer];
  // 细节会使云量偏多；零星几朵云时影响明显，因此减弱
  float strength = min(1.0, 10.0 * cover);
  for (int i = 0; i < 2; i++) {
    float detail = textureLod(cloudNoise, uv * DETAIL_REPEAT[i], level + log2(DETAIL_REPEAT[i]))[layer];
    n += strength * DETAIL_STRENGTH[i] * (detail - 0.5);
  }

  float softness = SOFTNESS[layer];
  float edge = (1.0 - cover) * (1.0 + softness) - softness;
  float density = smoothstep(edge, edge + softness, n);
  float core = clamp((n - 1.0 + cover) / max(0.01, cover), 0.0, 1.0);
  float unresolved = smoothstep(3.0, 7.0, level);
  float thickness = mix(density * (0.2 + 1.6 * core), 1.0, unresolved);
  // 分辨不出的份额只加在云缝里，否则过渡处无论云量多少都连成一条实带
  float present = min(1.0, 20.0 * density);
  return vec2(mix(present, cover, unresolved), cloudDepths[layer] * thickness);
}

/** 穿过云底以下的雨、雪与雾后剩下的光。晴天的雾有多厚无从得知，因此只按云影的比例计入 */
vec3 throughMist(vec3 direction) {
  return exp(-shroud * mist * 1000.0 * cloudDistance(direction.z, cloudRises.x));
}

void main() {
  vec3 direction = normalize(pixelDirection(screen));
  direction.z = abs(direction.z);
  vec3 air = airlight(direction, vec2(1.0));
  vec3 dull = dullAir(direction, direction.z);
  vec3 glow = sampleSky(overcastGlow, direction).rgb;
  vec3 light = vec3(0.0);
  float through = 1.0;
  for (int layer = 0; layer < 3; layer++) {
    if (cloudCover[layer] <= 0.0) continue;
    vec2 shape = cloudShape(layer, direction);
    if (shape.y < THINNEST) continue;
    vec4 cloud = cloudLight(layer, shape.y, direction, air, dull, glow[layer]);
    light += through * shape.x * cloud.rgb;
    through *= mix(1.0, cloud.a, shape.x);
  }
  vec3 left = throughMist(direction);
  light = mix(dull, light, left);
  color = vec4(min(vec3(6e4), light), through * left.g);
}
