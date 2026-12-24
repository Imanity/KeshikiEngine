in vec2 screen;
out vec4 color;

void main() {
  color = vec4(min(vec3(6e4), exposedSky(normalize(pixelDirection(screen)))), 0.0);
}
