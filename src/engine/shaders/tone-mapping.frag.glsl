uniform sampler2D radiance;
uniform sampler2D bloom;
/** 每一级光晕分走的光 */
uniform float scatter;
/** 日月过曝的部分，见 disc-glare.ts */
uniform vec2 screenSize;
uniform vec2 glareCenters[2];
uniform float glareSpreads[2];
uniform vec3 glareFluxes[2];
uniform vec3 whiteBalance;
uniform float exposure;
uniform bool eye;

in vec2 screen;
out vec4 color;

vec3 toSrgb(vec3 c) {
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// 交错梯度噪声，消除暗部色带
float dither(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5;
}

/** 线性 sRGB → XYZ，按列存放 */
const mat3 TO_XYZ = mat3(0.4124, 0.2126, 0.0193, 0.3576, 0.7152, 0.1192, 0.1805, 0.0722, 0.9505);

// 暗处由视杆细胞主导，几乎没有颜色并略微偏蓝
vec3 nightVision(vec3 c) {
  vec3 xyz = TO_XYZ * c;
  // 明视亮度 → 暗视亮度，Larson 等 1997；除以白色的比值，使白色亮度不变
  float rods = max(0.0, xyz.y * (1.33 * (1.0 + (xyz.y + xyz.z) / max(xyz.x, 1e-9)) - 1.68)) / 2.57;
  // 视杆细胞所占比重，Krawczyk 等 2005
  float share = 0.04 / (0.04 + xyz.y / exposure);
  return mix(c, rods * vec3(0.93, 1.0, 1.21), share);
}

// 照片：白平衡与影调曲线，见 core/photometry/exposure.ts
vec3 develop(vec3 c) {
  return MIDDLE_GRAY * pow(c * whiteBalance / MIDDLE_GRAY, vec3(CONTRAST));
}

void main() {
  float levels = float(BLOOM_LEVELS);
  vec3 light = mix(texture(radiance, screen).rgb, texture(bloom, screen).rgb / levels, scatter * levels);
  for (int i = 0; i < 2; i++)
    light += scatter * glareFluxes[i] * glare(screen * screenSize - glareCenters[i], glareSpreads[i]);
  light = eye ? nightVision(light) : develop(light);
  color = vec4(toSrgb(1.0 - exp(-light)) + dither(gl_FragCoord.xy) / 255.0, 1.0);
}
