in vec2 offset;
in vec3 peak;
out vec4 color;

void main() {
  color = vec4(peak * pow(1.0 + dot(offset, offset), -2.5), 0.0);
}
