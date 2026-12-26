// 街上的灯光，地面与建筑共用。依赖 snow 与 daylight
/** 机位在道路图各级中的位置。每级四层，见 core/roads/road-map.ts 与 street-lamps.ts */
uniform vec2 roadCenters[ROAD_LEVELS];
/** 最近一级每格的边长，米 */
uniform float roadSpacing;
uniform bool roadsKnown;
/** 路灯亮着的程度，0–1 */
uniform float lampsLit;

/** 每级的各层：宽度与种类、离中心线的距离及其下一个字节、路灯的照度 */
const int ROAD_LAYERS = 4;
/** 离窗口的边不到这么多格时改用下一级 */
const float ROAD_MARGIN = 4.0;
/** 推算了路灯的地方，其余的灯光（招牌、橱窗、窗里透出的）占市区平均照度的比例，约数 */
const float SPILLED = 0.5;

/** 用哪一级道路图：每格不小于 width 米；都盖不住时为 ROAD_LEVELS。cell 为某处在其中的位置，格 */
int roadLevel(vec2 mercator, float width, out vec2 cell) {
  int level = clamp(int(log2(max(1.0, width / roadSpacing))), 0, ROAD_LEVELS);
  for (; level < ROAD_LEVELS; level++) {
    float scale = PIXELS_PER_RADIAN * ROAD_SCALE * exp2(-float(level));
    cell = roadCenters[level] + mercator * vec2(scale, -scale);
    if (all(greaterThan(cell, vec2(ROAD_MARGIN))) && all(lessThan(cell, vec2(LEVEL_SIZE - ROAD_MARGIN)))) break;
  }
  return level;
}

/** 灯光在平地上的照度，lx；width 为一个像素所跨的范围，米 */
vec3 lampLight(vec2 offset, vec2 mercator, float width) {
  vec3 average = streetLight * builtUpAt(offset);
  if (!roadsKnown) return average;
  vec2 cell;
  int level = roadLevel(mercator, width, cell);
  if (level >= ROAD_LEVELS) return average;
  int layer = 2 * LEVELS + ROAD_LAYERS * level + 3;
  float code = textureLod(covers, vec3(cell / LEVEL_SIZE, float(layer)), 0.0).r;
  return SPILLED * average + lampsLit * MOST_STREET_LUX * code * code * LAMP_COLOR;
}
