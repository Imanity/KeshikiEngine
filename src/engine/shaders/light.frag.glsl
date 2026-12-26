in vec2 offset;
flat in float disc;
in vec3 peak;
flat in float range;
out vec4 color;

/** 比这更暗的只是光晕，不算挡住了身后的山 */
const float SOLID = 0.05;

void main() {
  float beyond = max(0.0, length(offset) - disc);
  vec3 light = peak * pow(1.0 + beyond * beyond, -2.5);
  // 第四通道与建筑相同，供水面判断倒影中的灯有多远
  color = vec4(light, max(light.r, light.g) > SOLID ? -range : 0.0);
}
