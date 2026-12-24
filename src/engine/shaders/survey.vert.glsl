out vec2 texel;
out vec3 j2000;
out vec3 attenuation;

void main() {
  texel = uv;
  j2000 = position;
  vec3 apparent = toApparent(position);
  attenuation = transmittance(abs(apparent.z));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(apparent, 1.0);
}
