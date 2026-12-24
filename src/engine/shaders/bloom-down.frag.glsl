// 缩小一半，13 点采样，Jimenez 2014（SIGGRAPH，Call of Duty 后处理）
uniform sampler2D source;

in vec2 screen;
out vec4 color;

void main() {
  // 间距取自结果而不是来源，这样画面临时降低分辨率时光晕不变
  vec2 texel = 0.5 * vec2(dFdx(screen.x), dFdy(screen.y));
  vec3 inner = vec3(0.0);
  vec3 outer = vec3(0.0);
  for (int y = -1; y <= 1; y += 2)
    for (int x = -1; x <= 1; x += 2)
      inner += texture(source, screen + vec2(x, y) * texel).rgb;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      float weight = float((2 - abs(x)) * (2 - abs(y))) / 16.0;
      outer += texture(source, screen + 2.0 * vec2(x, y) * texel).rgb * weight;
    }
  color = vec4(inner * 0.125 + outer * 0.5, 1.0);
}
