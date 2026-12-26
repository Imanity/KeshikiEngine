// 一棵树立在哪里、是什么颜色，近处的树、远处的画像与影子共用。依赖 terrain 与 season。
// 各项数值见 core/forest/planting.ts，树冠的尺寸由 trees-layer.ts 注入
/** 东、北、树高、树根比地面低多少，米 */
in vec4 stand;
/** 树种、四周的树占多少、相对一般的宽度、随机数 */
in vec4 nature;
/** 影像在此处的颜色；第四项为 1 的，冬天落叶 */
in vec4 tint;

/** 树的坐标原点相对眼睛的位移，米 */
uniform vec2 forestShift;
/** 在海平面上，落叶已有多少天、离长叶还有多少天，见 core/forest/leaf-calendar.ts */
uniform vec2 leafless;
/** 隆冬时落叶树一律没有叶子，不看影像，见 core/forest/forest-type.ts */
uniform bool bareInWinter;

struct Tree {
  /** 树根相对眼睛的位置，米；不必画时 height 与 radius 为 0 */
  vec3 root;
  float height;
  /** 树冠的半径，米 */
  float radius;
  /** 由多高处开始有枝叶，以树高为 1 */
  float base;
  int crown;
  int look;
  /** 叶子已经落光 */
  bool bare;
  /** 叶子与树皮的反照率 */
  vec3 leaf;
  vec3 bark;
};

/** 离树干至少这么远，米 */
const float ELBOW_ROOM_M = 3.0;
/** 近处的树在这么远时换成画像，每棵早晚不同，免得同时变样；各在这么宽的一段中逐渐换过去，米 */
const vec2 MESH_RANGE = vec2(38.0, 45.0);
const float MESH_FADE = 1.0;
/** EOxCloudless 的显示值 0–1 对应反射率 0–0.36，见 ground.frag.glsl */
const float SEEN_RANGE = 0.36;
/** 由高空看去，树冠上有许多影子，比叶子自身暗；约数 */
const float LEAF_GAIN = 2.0;
/** 树叶再亮也不过如此；影像更亮的，是混进了旁边的空地或屋顶 */
const float LEAF_BRIGHTEST = 0.1;
/** 影像分不清是什么颜色时的树叶。影像隔着整层大气，偏青，近处的绿叶也向它靠拢 */
const vec3 PLAIN_LEAF = vec3(0.06, 0.09, 0.028);
const float FRESHER = 0.6;
const vec2 FRESHER_RANGE = vec2(80.0, 700.0);
/** 影像偏黄偏灰、不再像针叶时，针叶树仍是这个颜色 */
const vec3 NEEDLES = vec3(0.045, 0.075, 0.035);
const vec3 CONIFER_BARK = vec3(0.095, 0.075, 0.06);
const vec3 BROADLEAF_BARK = vec3(0.135, 0.12, 0.1);
/**
 * 有多绿、多鲜艳才算还有叶子：十二月下旬，屋久岛与明治神宫的常绿林多在 0.4 以上，
 * 北京天坛与日光多在 0.3 以下。红叶不绿，却很鲜艳
 */
const vec2 GREEN = vec2(0.24, 0.42);
const vec2 VIVID = vec2(0.52, 0.66);

/** 离推算的长叶、落叶之日还有这么多天时，不必再看影像 */
const float SURE_DAYS = 30.0;
/** 当季的颜色变化小于此值，就是没有看清地面：被云或雪盖住了 */
const float UNSEEN = 0.006;
/** 没有当季的影像时，同一处的树前后错开这么多天 */
const float STAGGER_DAYS = 12.0;

/** 叶子已经落光。greenLeaves 与 redLeaves 为影像上还有多少绿叶与红叶的颜色，isSeen 为看得清当季的地面 */
bool isBare(float greenLeaves, float redLeaves, bool isSeen, float elevation, float chance) {
  if (tint.a < 0.5) return false;
  float days = min(leafless.x + LEAF_FALL_PER_M * elevation, leafless.y + LEAF_OUT_PER_M * elevation);
  if (days < -SURE_DAYS) return false;
  if (days > SURE_DAYS && bareInWinter) return true;
  // 隆冬没有红叶，那时的红褐色是枝条与枯叶
  float leafy = days > SURE_DAYS ? greenLeaves : max(greenLeaves, redLeaves);
  if (isSeen) return leafy < 0.15 + 0.7 * chance;
  return days > STAGGER_DAYS * (2.0 * chance - 1.0);
}

/** 画像的次序，与 tree-atlas.ts 的 portraitLayer 一致 */
float portraitAt(int crown, int look, bool bare, bool above) {
  return float(SPRAYS + ((crown * LOOKS + look) * 2 + int(bare)) * 2 + int(above));
}

/** 地面相对眼睛的高度，米。NEAREST_M 以内画成从脚下连出去的平坡，见 terrain.glsl 的 findGround */
float groundBelow(vec2 offset, float range) {
  float outer = max(range, NEAREST_M);
  float height = heightAt(offset * outer / max(range, 1e-3), outer);
  return mix(-eyeHeight, height, range / outer) - (range > NEAREST_M ? CURVE * range * range : 0.0);
}

/** 树干或枝叶就在眼前，这样的树不画。与 core/forest/tree-line.ts 一致 */
bool isInTheWay(Tree tree, float range) {
  float eye = -tree.root.z / tree.height;
  return range < ELBOW_ROOM_M
    || (range < CROWN_MARGIN * tree.radius && eye > CROWNS[tree.crown].z && eye < 1.0);
}

Tree treeAt() {
  Tree tree;
  vec2 offset = stand.xy + forestShift;
  float range = length(offset);
  tree.height = stand.z;
  tree.root = vec3(offset, groundBelow(offset, range) - stand.w);
  bool conifer = nature.x < 0.5;
  tree.crown = 2 * int(nature.x) + int(nature.y < CROWDED);
  tree.look = int(nature.w * 97.0) % LOOKS;
  tree.base = CROWNS[tree.crown].x;
  tree.radius = CROWNS[tree.crown].y * stand.z * nature.z;
  if (isInTheWay(tree, range)) tree.height = tree.radius = 0.0;

  vec4 change = seasonChange(mercatorOffset(offset), range);
  vec3 seen = inSeason(tint.rgb * SEEN_RANGE, change);
  float bright = max(1e-3, dot(seen, LUMA));
  float green = (seen.g - 0.5 * (seen.r + seen.b)) / bright;
  float most = max(seen.r, max(seen.g, seen.b));
  float vivid = (most - min(seen.r, min(seen.g, seen.b))) / max(1e-3, most);
  float greenLeaves = smoothstep(GREEN.x, GREEN.y, green);
  float redLeaves = smoothstep(VIVID.x, VIVID.y, vivid);
  tree.bare = !conifer && isBare(greenLeaves, redLeaves, any(greaterThan(abs(change.rgb), vec3(UNSEEN))), eyeLevel + tree.root.z, nature.w);
  // 每棵的深浅略有不同
  float shade = 0.82 + 0.36 * fract(nature.w * 31.0);
  vec3 leaf = seen * LEAF_GAIN;
  leaf *= min(1.0, LEAF_BRIGHTEST / dot(leaf, LUMA));
  if (conifer) leaf = mix(NEEDLES, min(leaf, 1.6 * NEEDLES), greenLeaves);
  else {
    float fresher = FRESHER * greenLeaves * (1.0 - smoothstep(FRESHER_RANGE.x, FRESHER_RANGE.y, range));
    leaf = mix(leaf, PLAIN_LEAF * dot(leaf, LUMA) / dot(PLAIN_LEAF, LUMA), fresher);
    leaf = mix(PLAIN_LEAF, leaf, max(greenLeaves, redLeaves));
  }
  tree.leaf = leaf * shade;
  tree.bark = (conifer ? CONIFER_BARK : BROADLEAF_BARK) * shade;
  return tree;
}

/** 这么远的树，有多少仍按近处的画法 */
float meshShare(float range) {
  float limit = mix(MESH_RANGE.x, MESH_RANGE.y, fract(nature.w * 57.0));
  return 1.0 - smoothstep(limit, limit + MESH_FADE, range);
}
