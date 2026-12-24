uniform sampler2D map;
uniform float opacity;
uniform float exposure;
uniform float pixelAngle;
uniform sampler2D milkyWay;
uniform float milkyWayWeight;
/** 亮度由 fade.x 升到 fade.y 时，由巡天影像过渡到本影像 */
uniform vec2 fade;

in vec2 texel;
in vec3 j2000;
in vec3 attenuation;
out vec4 color;

/** 判断过渡所用的模糊程度：贴图边长的 1/96，使过渡不随单颗恒星起伏 */
const float BLUR_TEXELS = 96.0;

vec3 decode(vec3 value) {
  return FLOOR * (exp(value * STRETCH) - 1.0);
}

void main() {
  vec3 blurred = decode(textureLod(map, texel, log2(float(textureSize(map, 0).x) / BLUR_TEXELS)).rgb);
  float brightness = max(blurred.r, max(blurred.g, blurred.b));
  vec2 edge = smoothstep(0.0, 0.08, 0.5 - abs(texel - 0.5));
  // 影像已包含全部星光，抵消随后叠加的银河底图
  vec3 luminance = decode(texture(map, texel).rgb)
    - milkyWayWeight * skyMapLuminance(milkyWay, normalize(j2000), pixelAngle);
  color = vec4(
    luminance * attenuation * exposure,
    opacity * smoothstep(fade.x, fade.y, brightness) * edge.x * edge.y);
}
