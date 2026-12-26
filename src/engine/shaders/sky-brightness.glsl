// 与 core/photometry/sky-brightness.ts 的 skyLuminance 一致，由 atmosphere.gl.test.ts 校验
uniform float exposure;
uniform vec3 sunDirection;
uniform vec3 moonDirection;
/**
 * 散射查找表，左半为日光，右半为月光；两者合为一幅，以免超出纹理的数量限制。
 * 日食时月光可以忽略，天空却因月影而左右不对称：左右两半改为太阳右侧与左侧的天空。
 */
uniform bool eclipsed;
uniform sampler2D scatteredSmooth;
uniform sampler2D scatteredAerosol;
uniform vec3 airglow;
uniform vec3 rayleighDepth;
uniform vec3 aerosolDepth;
/** 光污染，见 core/photometry/light-pollution.ts */
uniform sampler2D skyglow; // 第四通道为视线所及的低云被灯光照亮的亮度，按阴天计
/** 地面的灯光照亮空气的比例，见 core/photometry/clouds.ts */
uniform float lampsPassed;
/** 云下的空气照不到日月的比例，以及头顶的平均亮度，见 core/photometry/clouds.ts */
uniform float shroud;
uniform vec3 ambient;

/** 沙尘使日、月四周的光晕变平的程度，见 core/photometry/phase.ts */
uniform vec2 glowBlur;

// Cornette & Shanks 1992
float aerosolPhase(float cosAngle, float blur) {
  float g2 = ASYMMETRY * ASYMMETRY;
  return 3.0 / (8.0 * PI) * (1.0 - g2) * (1.0 + cosAngle * cosAngle)
    / ((2.0 + g2) * pow(1.0 + g2 + blur - 2.0 * ASYMMETRY * cosAngle, 1.5));
}

vec3 scatteredLight(vec3 direction, vec3 source, float side, float beam, float blur) {
  float relative = atan(abs(direction.x * source.y - direction.y * source.x), dot(direction.xy, source.xy));
  float elevation = atan(direction.z, length(direction.xy));
  vec2 cell = vec2(relative / PI, sqrt(elevation / (0.5 * PI)));
  vec2 uv = (cell * vec2(SKY_VIEW_SIZE - 1) + 0.5) / vec2(SKY_VIEW_SIZE);
  uv.x = 0.5 * (uv.x + side);
  return textureLod(scatteredSmooth, uv, 0.0).rgb
    + textureLod(scatteredAerosol, uv, 0.0).rgb * aerosolPhase(dot(direction, source), blur) * beam;
}

vec3 airglowLight(float sinAltitude) {
  float thickness = 1.0 / sqrt(1.0 - 0.972 * (1.0 - sinAltitude * sinAltitude));
  float growth = log(thickness) / log(10.0);
  vec3 depth = (1.669 * growth - 0.146) * rayleighDepth + (1.732 * growth - 0.318) * aerosolDepth;
  return airglow * thickness * exp(-depth * thickness);
}

// 查方位 × 高度的表
vec4 sampleSky(sampler2D table, vec3 direction) {
  float azimuth = atan(direction.x, direction.y) / (2.0 * PI);
  float elevation = atan(abs(direction.z), length(direction.xy)) / (0.5 * PI);
  return sampleTable(table, vec2(fract(azimuth), sqrt(elevation)));
}

// 被灯光照亮的空气，已乘曝光
vec3 lampAir(vec3 direction) {
  return lampsPassed * sampleSky(skyglow, direction).rgb * exposure;
}

// 被日月与灯光照亮的空气，已乘曝光。视线低于地平线时按对称处理。
// beams 为日、月直射光照到沿途空气的比例
vec3 airlight(vec3 direction, vec2 beams) {
  vec3 mirrored = vec3(direction.xy, abs(direction.z));
  bool leftOfSun = direction.x * sunDirection.y < direction.y * sunDirection.x;
  vec3 scattered = eclipsed
    ? scatteredLight(mirrored, sunDirection, leftOfSun ? 1.0 : 0.0, beams.x, glowBlur.x)
    : scatteredLight(mirrored, sunDirection, 0.0, beams.x, glowBlur.x)
      + scatteredLight(mirrored, moonDirection, 1.0, beams.y, glowBlur.y);
  return max(vec3(0.0), scattered * TO_SRGB) + lampAir(direction);
}

// 晴空自身的亮度，已乘曝光
vec3 exposedSky(vec3 direction, vec2 beams) {
  return airlight(direction, beams) + airglowLight(abs(direction.z)) * exposure;
}

vec3 exposedSky(vec3 direction) {
  return exposedSky(direction, vec2(1.0));
}

// 云影里的空气，已乘曝光：只受四周的漫射光与灯光照亮。upward 为视线仰角的正弦
vec3 dullAir(vec3 direction, float upward) {
  return ambient * mix(DULL_GROUND, 1.0, cloudShare(upward, ASYMMETRY)) * exposure + lampAir(direction);
}
