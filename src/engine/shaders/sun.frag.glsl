uniform float exposure;
/** 圆面平均亮度，cd/m² */
uniform float fullLuminance;

in vec2 offset;
in float sinAltitude;
out vec4 color;

/** 临边昏暗的幂指数，Hestroffer & Magnan 1998：−0.023 + 0.292/λ，λ 取 0.61、0.54、0.45 µm */
const vec3 LIMB = vec3(0.456, 0.518, 0.626);

void main() {
  float r = length(offset);
  float edge = 1.0 - smoothstep(1.0 - fwidth(r), 1.0, r);
  float mu = sqrt(max(0.0, 1.0 - r * r));
  // 幂律在圆面上的平均值为 2/(α+2)，除以它使总亮度不变
  vec3 limb = pow(vec3(max(mu, 1e-3)), LIMB) * (LIMB + 2.0) / 2.0;
  vec3 radiance = fullLuminance * limb * transmittance(abs(sinAltitude)) * exposure;
  color = vec4(min(vec3(DISC_LIMIT), radiance), 1.0) * edge;
}
