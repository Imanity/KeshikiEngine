in vec2 across;
in vec3 light;
in float isTail;
out vec4 color;

/** 轮廓见 layers/comets-layer.ts；下限取半个像素，避免 1/ρ 在彗核处发散 */
void main() {
  float radius = length(across);
  float coma = pow(max(0.0, 1.0 - radius), 2.0) * exp(-COMA_FALLOFF * radius)
    / max(0.5 * length(fwidth(across)), radius);
  // 横向近似高斯分布
  float tail = exp(-4.5 * across.x * across.x);
  color = vec4(light * mix(coma, tail, isTail), 0.0);
}
