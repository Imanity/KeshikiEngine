// 与 core/photometry/clouds.ts 一致，由 clouds.gl.test.ts 校验
uniform float siteAltitude; // km
uniform vec3 cloudRises;
uniform vec3 cloudShade;
/** 晴空的漫射光在水平面上的照度，lx */
uniform vec3 clearSkylight;
uniform vec2 beamIlluminance; // 日、月，lx
/** 视线所及的各层云被灯光照亮的亮度，按阴天计 */
uniform sampler2D overcastGlow;

float cloudTransmission(float depth, float cosine) {
  float scaled = (1.0 - ASYMMETRY_CLOUD) * depth;
  return (2.0 / 3.0 + cosine + (2.0 / 3.0 - cosine) * exp(-scaled / cosine)) / (4.0 / 3.0 + scaled);
}

float cloudPhase(float cosAngle) {
  float g = ASYMMETRY_CLOUD;
  return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * cosAngle, 1.5));
}

float limbFactor(float depth, float slant) {
  return (1.0 - exp(-slant)) / (1.0 - exp(-depth / DIFFUSE_COSINE));
}

float scatterBeam(float depth, float slant, float cosSource, float cosAngle) {
  float incidence = max(LOWEST_COSINE, abs(cosSource));
  float path = depth / incidence;
  float excess = slant - path;
  float escaping = abs(excess) < 0.01 ? exp(-path) : (exp(-path) - exp(-slant)) / excess;
  float once = cloudPhase(cosAngle) * slant * escaping;
  float transmitted = cloudTransmission(depth, incidence);
  float fromAbove = max(0.0, transmitted - exp(-path) * (1.0 + path));
  float lit = smoothstep(-TERMINATOR, TERMINATOR, cosSource);
  return once + incidence / PI * mix(1.0 - transmitted, fromAbove, lit) * limbFactor(depth, slant);
}

/** 从机位沿视线到达高出 rise 处的距离，km */
float cloudDistance(float sinView, float rise) {
  float r = EARTH + siteAltitude;
  return sqrt(r * r * sinView * sinView + rise * (2.0 * r + rise)) - r * sinView;
}

/** 日月低到这个高度（正弦）以下，便照不到最高的云 */
const float UNLIT = -0.2;

vec3 beamLight(vec3 source, float illuminance, float depth, float slant, float radius, float distance, vec3 direction) {
  // 白天的月光可以忽略，与 daylight.glsl 一致
  if (source.z < UNLIT || illuminance < 1e-3 * clearSkylight.g) return vec3(0.0);
  float cosAngle = dot(direction, source);
  float cosSource = ((EARTH + siteAltitude) * source.z + distance * cosAngle) / radius;
  return illuminance * scatterBeam(depth, slant, cosSource, cosAngle) * directLight(radius, cosSource);
}

/** 返回云层的亮度（已乘曝光）与透过率；airlight、dull 为同方向被照亮与在云影里的空气，已乘曝光 */
vec4 cloudLight(int layer, float depth, vec3 direction, vec3 airlight, vec3 dull) {
  float r = EARTH + siteAltitude;
  float rise = cloudRises[layer];
  float distance = cloudDistance(direction.z, rise);
  float slant = depth * (r + rise) / (r * direction.z + distance);
  float through = exp(-slant);

  vec3 byBeams = beamLight(sunDirection, beamIlluminance.x, depth, slant, r + rise, distance, direction)
    + beamLight(moonDirection, beamIlluminance.y, depth, slant, r + rise, distance, direction);
  float transmitted = cloudTransmission(depth, DIFFUSE_COSINE);
  float limb = limbFactor(depth, slant);
  float skylight = (transmitted - exp(-depth / DIFFUSE_COSINE)) * limb / PI;
  float reflected = limb * (1.0 - transmitted) / (1.0 - cloudTransmission(CLOUD_OPTICAL_DEPTH.x, DIFFUSE_COSINE))
    * sampleSky(overcastGlow, direction)[layer];
  vec3 near = rayleighDepth * (1.0 - exp(-rise / RAYLEIGH_SCALE)) + aerosolDepth * (1.0 - exp(-rise / AEROSOL_SCALE));
  vec3 own = cloudShade[layer] * (max(vec3(0.0), byBeams * TO_SRGB) + clearSkylight * skylight)
    + LAMP_COLOR * reflected;
  // rayleighDepth 等为光学厚度，因此直接取指数
  vec3 left = exp(-near * airmass(direction.z));
  vec3 front = mix(near / (rayleighDepth + aerosolDepth) * airlight, (1.0 - left) * dull, shroud);
  vec3 light = own * exposure * left + (1.0 - through) * front;
  return vec4(light, through);
}
