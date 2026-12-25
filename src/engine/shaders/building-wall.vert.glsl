/** 墙的两端 */
in vec4 ends;
/** 底、两端的顶、层高 */
in vec4 rise;
/** 两端的窗序号、首层地面的高度、随机数 */
in vec4 bays;
in vec4 wallTint;

void main() {
  vec2 side = position.xy;
  vec2 along = ends.zw - ends.xy;
  facing = vec3(normalize(vec2(along.y, -along.x)), 0.0);
  tint = wallTint;
  lamp = vec4(0.0);
  traits = vec2(rise.w, bays.w);
  float height = mix(rise.x, mix(rise.y, rise.z, side.x), side.y);
  pane = vec2(mix(bays.x, bays.y, side.x), (height - bays.z) / rise.w);
  place(vec3(mix(ends.xy, ends.zw, side.x), height));
#ifndef CASTING
  // 背向眼睛的墙看不见，不必再画
  if (dot(facing.xy, ends.xy + shift.xy) > 0.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
#endif
}
