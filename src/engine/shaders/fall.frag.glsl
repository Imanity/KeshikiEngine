in vec2 local;
flat in vec3 shape;
flat in vec3 ragged;
flat in vec4 paint;
out vec4 color;

void main() {
  vec2 off = vec2(sign(local.x) * max(0.0, abs(local.x) - shape.x), local.y);
  vec2 lobes = sin(2.5 * off / shape.y + ragged.yz);
  float reach = length(off) + ragged.x * lobes.x * lobes.y;
  color = paint * clamp((shape.y + shape.z - reach) / (2.0 * shape.z), 0.0, 1.0);
}
