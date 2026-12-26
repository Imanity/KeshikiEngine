precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray sprays;
uniform int spray;
in vec2 texel;
in float bright;
in float nearer;
out vec4 color;

void main() {
  vec4 seen = vec4(0.0, 0.6, 0.0, 1.0);
  if (texel.x >= 0.0) seen = texture(sprays, vec3(texel, float(spray)));
  if (seen.a < 0.5) discard;
  color = vec4(seen.r, seen.g * bright, 0.5 + 0.5 * nearer, 1.0);
}
