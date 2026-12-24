uniform float exposure;
/** 圆面平均亮度，cd/m² */
uniform float fullLuminance;

in vec2 offset;
in float sinAltitude;
out vec4 color;

void main() {
  float r = length(offset);
  float edge = 1.0 - smoothstep(1.0 - fwidth(r), 1.0, r);
  float mu = sqrt(max(0.0, 1.0 - r * r));
  // 幂律在圆面上的平均值为 2/(α+2)，除以它使总亮度不变
  vec3 limb = pow(vec3(max(mu, 1e-3)), LIMB_DARKENING) * (LIMB_DARKENING + 2.0) / 2.0;
  vec3 radiance = fullLuminance * limb * transmittance(abs(sinAltitude)) * exposure;
  color = vec4(min(vec3(DISC_LIMIT), radiance), 1.0) * edge;
}
