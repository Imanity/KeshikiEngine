uniform float exposure;
/** 满月时、平均反照率处的亮度，cd/m² */
uniform float fullLuminance;
/** 地球反照照亮的亮度 */
uniform vec3 earthshine;
uniform vec3 center;
uniform vec3 lightDirection;
/** 地平坐标系 → 月固坐标系（x 指向月面中央经线，z 指向北极） */
uniform mat3 toBody;
uniform sampler2D albedoMap;
uniform sampler2D slopeMap;
uniform float meanAlbedo;
/** 月食，见 core/photometry/earth-shadow.ts；长度以月球半径为单位，方向均为地平坐标系 */
uniform bool inShadow;
uniform vec3 shadowAxis;
uniform vec3 shadowOffset;
/** 本影与半影的半径 */
uniform vec2 shadowRadii;
/** 自半影外缘到影轴，各处剩余的光的自然对数 */
uniform vec3 shadowLogLight[SHADOW_STEPS];

in vec3 right;
in vec3 up;
in vec2 offset;
in float sinAltitude;
out vec4 color;

vec3 lightInShadow(vec3 normal) {
  vec3 place = shadowOffset + normal;
  float apart = length(place - dot(place, shadowAxis) * shadowAxis);
  float depth = apart > shadowRadii.x
    ? SHADOW_EDGE * max(0.0, shadowRadii.y - apart) / (shadowRadii.y - shadowRadii.x)
    : SHADOW_EDGE + (1.0 - SHADOW_EDGE) * (shadowRadii.x - apart) / shadowRadii.x;
  float position = depth * float(SHADOW_STEPS - 1);
  int index = min(SHADOW_STEPS - 2, int(position));
  return exp(mix(shadowLogLight[index], shadowLogLight[index + 1], position - float(index)));
}

void main() {
  float r = length(offset);
  float edge = 1.0 - smoothstep(1.0 - fwidth(r), 1.0, r);
  vec3 normal = offset.x * right + offset.y * up - sqrt(max(0.0, 1.0 - r * r)) * center;
  vec3 body = toBody * normal;
  vec2 uv = vec2(0.5 + atan(body.y, body.x) / (2.0 * PI), 0.5 - asin(clamp(body.z, -1.0, 1.0)) / PI);

  vec3 pole = vec3(0.0, 0.0, 1.0) * toBody;
  vec3 east = normalize(cross(pole, normal));
  vec3 north = cross(normal, east);
  vec2 slope = (texture(slopeMap, uv).rg * 2.0 - 1.0) * MAX_SLOPE;
  vec3 surface = normalize(normal - slope.x * east - slope.y * north);

  // 月壤的反射近似 Lommel–Seeliger 定律，因此满月边缘并不变暗
  float incidence = max(0.0, dot(surface, lightDirection));
  float emission = max(0.05, -dot(normal, center));
  // 起伏只能让晨昏线附近的山峰提前照亮，不能照亮深处的夜面
  float day = smoothstep(-0.06, 0.02, dot(normal, lightDirection));
  float lit = 2.0 * incidence / (incidence + emission) * day;

  vec3 albedo = texture(albedoMap, uv).rgb / meanAlbedo;
  vec3 sunlight = inShadow ? lightInShadow(normal) : vec3(1.0);
  vec3 radiance = (fullLuminance * lit * sunlight + earthshine) * albedo * transmittance(abs(sinAltitude)) * exposure;
  color = vec4(min(vec3(DISC_LIMIT), radiance), 1.0) * edge;
}
