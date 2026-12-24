uniform sampler2D zodiacalTable;
/** J2000 赤道 → 黄道；太阳的黄经，弧度 */
uniform mat3 ecliptic;
uniform float sunLongitude;

// 与 core/photometry/zodiacal-light.ts 一致；表的刻度在低值处为 5°，高值处为 15°
float zodiacalLight(vec3 j2000) {
  vec3 v = ecliptic * j2000;
  float longitude = degrees(abs(mod(atan(v.y, v.x) - sunLongitude + PI, 2.0 * PI) - PI));
  float latitude = degrees(abs(asin(clamp(v.z, -1.0, 1.0))));
  float row = longitude <= 45.0 ? longitude / 5.0 : 6.0 + longitude / 15.0;
  float column = latitude <= 30.0 ? latitude / 5.0 : 4.0 + latitude / 15.0;
  return exp(texture(zodiacalTable, (vec2(column, row) + 0.5) / vec2(textureSize(zodiacalTable, 0))).r);
}
