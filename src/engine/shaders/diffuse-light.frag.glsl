// 大气外的弥散光：银河底图与黄道光，经大气消光
uniform float pixelAngle;
uniform float exposure;
/** 暗于 11 等的恒星 */
uniform sampler2D milkyWay;
uniform float milkyWayWeight;
/** 9–11 等的恒星，抹匀约 1°；逐颗画出后由它们代替 */
uniform sampler2D faintStars;
uniform float resolvedStars;
/** 星云中 Hα 以外的光与邻近星系；放大后由巡天影像代替 */
uniform sampler2D nebulae;
uniform float resolvedNebulae;
/** 发射星云的 Hα 强度，以及 1 瑞利在当前相机中等效的亮度 */
uniform sampler2D hAlpha;
uniform vec3 hAlphaResponse;

in vec2 screen;
out vec4 color;

void main() {
  vec3 direction = normalize(pixelDirection(screen));
  vec3 j2000 = removeRefraction(direction) * celestial; // 左乘行向量即乘以逆矩阵
  vec3 light = zodiacalLight(j2000) + milkyWayWeight * (
    skyMapLuminance(milkyWay, j2000, pixelAngle)
    + (1.0 - resolvedStars) * skyMapLuminance(faintStars, j2000, pixelAngle)
    + (1.0 - resolvedNebulae) * skyMapLuminance(nebulae, j2000, pixelAngle)
    + hAlphaIntensity(hAlpha, j2000, pixelAngle) * hAlphaResponse);
  color = vec4(light * transmittance(abs(direction.z)) * exposure, 0.0);
}
