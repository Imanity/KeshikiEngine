// 以经纬度展开的全天亮度贴图，编码见 core/photometry/luminance-map.ts
// 贴图以赤经 0h 为中心，赤经向左增大
vec2 skyMapPosition(vec3 j2000) {
  return vec2(0.5 - atan(j2000.y, j2000.x) / (2.0 * PI), 0.5 - asin(clamp(j2000.z, -1.0, 1.0)) / PI);
}

// 赤经在边界处跳变，不能用自动求导选取细节级别，因此传入每像素的角度
vec3 skyMapValue(sampler2D map, vec3 j2000, float pixelAngle) {
  float level = log2(pixelAngle * float(textureSize(map, 0).y) / PI);
  return textureLod(map, skyMapPosition(j2000), level).rgb;
}

vec3 skyMapLuminance(sampler2D map, vec3 j2000, float pixelAngle) {
  return MAP_FLOOR * (exp(skyMapValue(map, j2000, pixelAngle) * MAP_STRETCH) - 1.0);
}
