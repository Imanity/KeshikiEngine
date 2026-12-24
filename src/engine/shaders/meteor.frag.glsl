in float across;
in vec3 light;
out vec4 color;

void main() {
  // 横向近似高斯分布
  color = vec4(light * exp(-4.5 * across * across), 0.0);
}
