// 原样抄入数组纹理的一层。空白处补上近旁的颜色，缩小以后边缘才不会发黑
uniform sampler2D flat2d;
uniform sampler2DArray stacked;
/** 由 stacked 的哪一层抄来；为 −1 时取 flat2d */
uniform int layer;
in vec2 screen;
out vec4 color;

const vec3 BLANK = vec3(0.8, 0.45, 0.5);

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  if (layer >= 0) {
    color = texelFetch(stacked, ivec3(at, layer), 0);
    return;
  }
  color = texelFetch(flat2d, at, 0);
  // 多重采样把颜色与空白的 0 平均过
  color.rgb = color.a > 0.0 ? color.rgb / color.a : BLANK;
}
