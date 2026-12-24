// 放大一倍，3×3 帐篷滤波，再叠加同级的细节
uniform sampler2D source; // 更小一级的累加结果
uniform sampler2D detail; // 同级的缩小图

in vec2 screen;
out vec4 color;

void main() {
  vec2 texel = 1.0 / vec2(textureSize(source, 0));
  vec3 sum = vec3(0.0);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++)
      sum += texture(source, screen + vec2(x, y) * texel).rgb * float((2 - abs(x)) * (2 - abs(y))) / 16.0;
  color = vec4(sum + texture(detail, screen).rgb, 1.0);
}
