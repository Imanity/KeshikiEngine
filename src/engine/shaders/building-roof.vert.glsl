in vec4 roofTint;

void main() {
  facing = normal;
  tint = roofTint;
  lamp = vec4(0.0);
  traits = vec2(1.0, 0.0);
  pane = vec2(0.0);
  place(position);
}
