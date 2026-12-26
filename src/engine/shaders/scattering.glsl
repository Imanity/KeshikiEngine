// 与 core/photometry/light-path.ts 一致；常数由 sky-uniforms.ts 注入
uniform sampler2D transmittanceTable;
uniform sampler2D multipleTable;

/** 颗粒物的消光、第一次散射与此后各次散射，相对标准大气的消光；见 core/photometry/atmosphere.ts 中的 Particles */
uniform vec3 aerosolDimming;
uniform vec3 aerosolScattering;
uniform vec3 aerosolDiffusing;

float distanceToTop(float r, float mu) {
  // 改写成差的形式，避免大数相减损失精度
  float top = EARTH + TOP;
  return -r * mu + sqrt(max(0.0, r * r * mu * mu + (top - r) * (top + r)));
}

vec3 directLight(float r, float muSource) {
  float rho = sqrt(max(0.0, (r - EARTH) * (r + EARTH)));
  float reach = sqrt(TOP * (TOP + 2.0 * EARTH));
  float visible = clamp((muSource + rho / r) * r / (2.0 * EARTH * SUN_RADIUS) + 0.5, 0.0, 1.0);
  float near = EARTH + TOP - r;
  float u = (distanceToTop(r, muSource) - near) / (rho + reach - near);
  // 第四通道为途经的气溶胶量，据此换算到当前浓度
  vec4 passed = sampleTable(transmittanceTable, vec2(u, rho / reach));
  return passed.rgb * exp((1.0 - aerosolDimming) * AEROSOL * passed.a) * visible * visible * (3.0 - 2.0 * visible);
}

vec3 multipleLight(float altitude, float muSource) {
  float turn = asin(clamp(muSource, -1.0, 1.0)) / (0.5 * PI);
  float root = sign(turn) * sqrt(abs(turn));
  vec2 uv = vec2((root - LOWEST_ROOT) / (1.0 - LOWEST_ROOT), sqrt(max(0.0, altitude) / TOP));
  return exp(sampleTable(multipleTable, uv).rgb);
}
