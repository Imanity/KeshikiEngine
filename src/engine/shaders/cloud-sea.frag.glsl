// 天际线以上、云海的边缘以下：没有山挡住的云海
in vec2 screen;
out vec4 color;

void main() {
  vec3 direction = normalize(pixelDirection(screen));
  if (reachLevel(direction.z / max(1e-4, length(direction.xy)), lowCloud.y) < 0.0) discard;
  Outlook outlook = lookAlong(direction, ENDLESS);
  float through = throughCloud(outlook.cloud, outlook.across, ENDLESS);
  color = vec4(min(vec3(6e4), (1.0 - through) * outlook.cloudlight), through);
}
