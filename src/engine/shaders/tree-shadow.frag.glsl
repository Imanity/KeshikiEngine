uniform sampler2DArray foliage;
in vec3 texel;

void main() {
  if (texture(foliage, texel).a < 0.4) discard;
}
