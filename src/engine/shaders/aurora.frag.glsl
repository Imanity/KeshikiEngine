// 沿视线穿过发光的各层，由足迹得知每处有多少光
in vec2 screen;
out vec4 color;

uniform sampler2D footprint;
/** 每升高 1 km，沿磁力线回到足迹要水平移动多少 km */
uniform vec2 lean;
/** 各层的边界，km */
uniform float edges[AURORA_STEPS + 1];
/** 绿线、红线各为 1 kR 时，每层的亮度，cd/m² */
uniform vec3 greenShades[AURORA_STEPS];
uniform vec3 redShades[AURORA_STEPS];

vec2 locate(vec2 heading, float level, float up, float heightKm, out float slope) {
  float cosine = level * EARTH_KM / (EARTH_KM + heightKm);
  slope = sqrt(1.0 - cosine * cosine);
  float distanceKm = EARTH_KM * atan(slope * level - cosine * up, cosine * level + slope * up);
  vec2 foot = heading * distanceKm + lean * (heightKm - FOOT_KM);
  return 0.5 + asinh(foot / FOOTPRINT_KM) / (2.0 * FOOTPRINT_SPAN);
}

void main() {
  vec3 direction = normalize(pixelDirection(screen));
  vec3 straight = removeRefraction(direction);
  if (straight.z <= 0.0) {
    color = vec4(0.0);
    return;
  }
  float level = max(1e-5, length(straight.xy));
  vec2 heading = straight.xy / level;
  float slope;
  vec2 below = locate(heading, level, straight.z, edges[0], slope);
  vec3 light = vec3(0.0);
  float texel = 1.0 / float(textureSize(footprint, 0).x);
  for (int i = 0; i < AURORA_STEPS; i++) {
    vec2 above = locate(heading, level, straight.z, edges[i + 1], slope);
    vec2 span = above - below;
    // 一层之内视线扫过的一段，由各向异性过滤取平均，不必细分；相邻两层重叠一半，免得露出分层的条纹
    vec2 beside = vec2(-span.y, span.x) * texel / max(1e-9, length(span));
    vec2 strength = textureGrad(footprint, 0.5 * (above + below), 2.0 * span, beside).rg;
    light += (strength.r * greenShades[i] + strength.g * redShades[i]) / slope;
    below = above;
  }
  color = vec4(min(vec3(6e4), light * exposure * transmittance(max(0.0, direction.z))), 0.0);
}
