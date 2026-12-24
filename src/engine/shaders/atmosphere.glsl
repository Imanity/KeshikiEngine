// 与 core/astro/refraction.ts、core/photometry/atmosphere.ts 保持一致，由 atmosphere.gl.test.ts 校验
uniform mat3 celestial; // J2000 → 地平坐标系（x 东，y 北，z 天顶）
uniform float airDensity;
uniform vec3 extinction;

float airmass(float sinAltitude) {
  float c = max(0.0, sinAltitude);
  return 1.0 / (c + 0.025 * exp(-11.0 * c));
}

vec3 transmittance(float sinAltitude) {
  return exp(-0.4 * log(10.0) * extinction * airmass(sinAltitude));
}

// 朝天顶抬升 angle 弧度
vec3 lift(vec3 direction, float angle) {
  float horizontal = max(1e-5, length(direction.xy));
  vec3 towardZenith = vec3(-direction.z * direction.xy, horizontal * horizontal) / horizontal;
  return cos(angle) * direction + sin(angle) * towardZenith;
}

float altitudeDegrees(vec3 direction) {
  return degrees(atan(direction.z, length(direction.xy)));
}

// Sæmundsson 公式：真方向 → 视方向
vec3 applyRefraction(vec3 direction) {
  float altitude = altitudeDegrees(direction);
  float h = max(-1.0, altitude);
  float arcminutes = 1.02 / tan(radians(h + 10.3 / (h + 5.11)));
  return lift(direction, radians(arcminutes / 60.0) * airDensity * min(1.0, (altitude + 90.0) / 89.0));
}

// Bennett 公式：视方向 → 真方向，与上式互逆，误差小于 1′
vec3 removeRefraction(vec3 direction) {
  float altitude = altitudeDegrees(direction);
  float h = max(-0.4, altitude);
  float arcminutes = 1.0 / tan(radians(h + 7.31 / (h + 4.4)));
  return lift(direction, -radians(arcminutes / 60.0) * airDensity * min(1.0, (altitude + 90.0) / 89.6));
}

vec3 toApparent(vec3 j2000) {
  return applyRefraction(celestial * j2000);
}
