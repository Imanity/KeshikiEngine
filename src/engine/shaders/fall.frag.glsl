in vec2 local;
flat in vec3 shape;
flat in vec4 paint;
out vec4 color;

void main() {
  float off = length(vec2(max(0.0, abs(local.x) - shape.x), local.y));
  color = paint * clamp((shape.y + shape.z - off) / (2.0 * shape.z), 0.0, 1.0);
}
