// 由侧面或上面正对着画一棵树，见 tree-atlas.ts
in vec3 position;
in vec2 uv;
in float shade;

/** 由多高处开始有枝叶，与画面横向到树干的最远距离，以树高为 1 */
uniform vec2 crown;
uniform bool above;

out vec2 texel;
out float bright;
/** 离树干所在平面的远近，朝着眼睛为正 */
out float nearer;

/** 画幅上下各多出一点，与 tree.glsl 一致 */
const vec2 RISE = vec2(-0.02, 1.08);

void main() {
  texel = uv;
  bright = shade;
  vec3 at = above ? position : vec3(position.xz, -position.y);
  if (above) {
    at.xy /= crown.y;
    // 由上往下看，树梢最近
    nearer = 2.0 * position.z - 1.0;
  } else {
    at.x /= crown.y;
    at.y = 2.0 * (at.y - RISE.x) / (RISE.y - RISE.x) - 1.0;
    nearer = at.z / crown.y;
  }
  gl_Position = vec4(at.xy, -0.9 * nearer, 1.0);
}
