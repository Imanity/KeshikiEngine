uniform float exposure;
/** 日面的平均亮度，cd/m² */
uniform float fullLuminance;

in vec2 offset;
in float sinAltitude;
out vec4 color;

void main() {
  float r = max(1.0, length(offset));
  // 各项为系数与到日心距离的负幂次，见 core/photometry/discs.ts
  float brightness = 0.0;
  for (int i = 0; i < CORONA.length(); i++) brightness += CORONA[i].x * pow(r, -CORONA[i].y);
  float center = fullLuminance * (LIMB_DARKENING.g + 2.0) / 2.0;
  float edge = 1.0 - smoothstep(0.7 * EXTENT, EXTENT, r);
  color = vec4(1e-6 * center * brightness * edge * transmittance(abs(sinAltitude)) * exposure, 0.0);
}
