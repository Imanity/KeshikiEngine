in vec4 roofTint;

/** 桥梁的侧面离街道较高，不按墙脚处被四周的楼遮挡来算，米 */
const float BRIDGE_HEIGHT_M = 25.0;
/** 大桥的桥塔有景观照明，样式见 core/buildings/massing.ts；照度，lx，是示意 */
const int FLOODLIT = 5;
const float TOWER_LUX = 60.0;

void main() {
  facing = normal;
  tint = roofTint;
  lamp = vec4(0.0);
#ifdef MOST_LAMP_LUX
  if (int(round(tint.a * 255.0)) == FLOODLIT) {
    lamp.rgb = sqrt(TOWER_LUX / MOST_LAMP_LUX * COOL_LAMP);
    tint.a = 0.0;
  }
#endif
  traits = vec2(1.0, 0.0);
  pane = vec2(0.0, normal.z < 0.1 ? BRIDGE_HEIGHT_M : 0.0);
  place(position);
}
