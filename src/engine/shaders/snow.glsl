// 各处的积雪，地面与屋顶共用。依赖 terrain 与 ground-weather
/**
 * 合为一个纹理以免超出数量限制，每格与同一级地形一样大，各层依次为：看清的那天的积雪、水面、
 * 道路（见 ground.frag.glsl），以及此后又盖上的雪
 */
uniform sampler2DArray covers;
/** 机位在积雪图各级中的位置；移动机位后与地形错开 */
uniform vec2 snowCenters[LEVELS];
uniform bool snowKnown;
/** 眼睛的海拔，米 */
uniform float eyeElevation;

/** 可见光反照率：融化的旧雪约 0.5，新雪可超过 0.95，多数在 0.70–0.85；Grenfell 与 Maykut 1977 */
const vec3 SNOW_ALBEDO = vec3(0.8);
/** 雪难以留在 40° 以上的陡坡，到 60° 时只剩零星；以法线的竖直分量表示 */
const vec2 STEEP = vec2(0.77, 0.5);

/** 影像看清的那天，被雪覆盖的比例 */
float surveyedSnow(vec2 mercator, int level) {
  return textureLod(covers, cellFrom(snowCenters[level], mercator, level), 0.0).r;
}

/** 此后又被雪盖住的比例；height 相对眼睛，米 */
float fallenSnow(vec2 mercator, int level, float height) {
  float fallen = freshSnowAt(height + eyeElevation);
  if (level >= CHANGING_LEVELS) return fallen;
  vec3 cell = cellFrom(snowCenters[level], mercator, level) + vec3(0.0, 0.0, FALLEN_LAYER);
  return max(fallen, textureLod(covers, cell, 0.0).r);
}
