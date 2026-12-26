// 树投下的影子：两块互相垂直的侧面画像，加上一块由上面看的，光由哪个方向来都有影子。依赖 tree
/** 画像中的位置，以及是由上面看的 */
in vec3 portrait;

out vec3 texel;

void main() {
  Tree tree = treeAt();
  texel = vec3(portrait.xy, portraitAt(tree.crown, tree.look, tree.bare, portrait.z > 0.5));
  // 由上面看的一块放在树冠底部：它只管树下的影子，树冠自身的明暗由枝叶的朝向决定
  float level = portrait.z > 0.5 ? mix(tree.base, 1.0, 0.08) : position.z;
  vec3 at = vec3(position.xy * CROWN_MARGIN * tree.radius, level * tree.height);
  gl_Position = projectionMatrix * viewMatrix * vec4(tree.root + at, 1.0);
}
