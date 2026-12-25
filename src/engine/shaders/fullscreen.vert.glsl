#ifndef DEPTH
#define DEPTH 0.0
#endif
out vec2 screen;

void main() {
  screen = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, DEPTH, 1.0);
}
