in vec4 roofTint;

/** 桥梁的侧面离街道较高，不按墙脚处被四周的楼遮挡来算，米 */
const float BRIDGE_HEIGHT_M = 25.0;

void main() {
  facing = normal;
  tint = roofTint;
  lamp = vec4(0.0);
  traits = vec2(1.0, 0.0);
  pane = vec2(0.0, normal.z < 0.1 ? BRIDGE_HEIGHT_M : 0.0);
  place(position);
}
