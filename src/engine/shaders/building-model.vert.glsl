/** 第几扇窗、第几层；层高、随机数 */
in vec4 panes;
in vec4 modelTint;
#ifdef PHOTOGRAPHED
/** 各个朝向的贴图换算为反照率所乘的系数，见 core/buildings/photo-light.ts */
uniform vec3 photoGains[FACES];
out vec2 photoAt;
flat out vec3 photoGain;

vec3 gainFor(vec3 normal) {
  if (normal.z > 0.5) return photoGains[FACES - 1];
  float sector = atan(normal.x, normal.y) * float(FACES - 1) / (2.0 * PI) + float(FACES - 1);
  int before = int(sector) % (FACES - 1);
  return mix(photoGains[before], photoGains[(before + 1) % (FACES - 1)], fract(sector));
}
#endif

void main() {
  facing = normal;
  tint = modelTint;
  pane = panes.xy;
  traits = panes.zw;
#ifdef PHOTOGRAPHED
  photoAt = uv;
  photoGain = gainFor(normal);
#endif
  place(position);
}
