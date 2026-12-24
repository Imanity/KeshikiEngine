/** Hα 强度，瑞利 */
float hAlphaIntensity(sampler2D map, vec3 j2000, float pixelAngle) {
  return H_ALPHA_FLOOR * (exp(skyMapValue(map, j2000, pixelAngle).r * H_ALPHA_STRETCH) - 1.0);
}

/** 影像红通道中发射星云的预期亮度，见 core/photometry/dss.ts */
float dssNebula(float rayleighs) {
  return min(DSS_MAX_LUMINANCE, DSS_H_ALPHA_SLOPE * max(0.0, rayleighs - DSS_H_ALPHA_THRESHOLD));
}

/** 从影像的亮度中去掉 Hα，见 core/photometry/dss.ts */
vec3 withoutHAlpha(vec3 luminance, float expected) {
  return luminance - clamp(luminance - max(0.0, luminance.b), 0.0, expected);
}
