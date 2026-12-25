// 与 core/photometry/phase.ts 的 cloudShare 一致，由 atmosphere.gl.test.ts 校验
float cloudShare(float upward, float asymmetry) {
  float z2 = upward * upward;
  float g2 = asymmetry * asymmetry;
  float third = -0.875 * (2.5 * z2 - 1.5);
  float fifth = 0.6875 * ((7.875 * z2 - 8.75) * z2 + 1.875);
  return 0.5 + 0.5 * asymmetry * upward * (1.5 + g2 * (third + g2 * fifth));
}
