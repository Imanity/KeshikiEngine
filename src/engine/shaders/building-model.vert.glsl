/** 第几扇窗、第几层；层高、随机数 */
in vec4 panes;
in vec4 modelTint;
/** 只有地标才给出，其余为 0 */
in vec4 glow;
/** 背面退后的深度，24 位深度缓冲的五档 */
const float BEHIND = 6e-7;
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
  lamp = glow;
#ifdef PHOTOGRAPHED
  photoAt = uv;
  photoGain = gainFor(normal);
#endif
  place(position);
  // 只写深度的那一遍退后了两档，600 m 外约 4 cm、3 km 外约 1 m：细杆件的背面在边缘处会画到正面之上，
  // 被太阳照亮时成了一串白点。背对眼睛的面因此再退几档
  if (dot(normal, vec3(spot.xy, spot.z + mirrorRise)) > 0.0) gl_Position.z += BEHIND * gl_Position.w;
}
