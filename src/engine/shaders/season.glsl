// 影像换成当季的颜色；常数由 season-uniforms.ts 注入
/** 当季的颜色与影像之比，放在天空矢量之后的几层，见 core/terrain/season-colors.ts */
uniform vec2 seasonCenters[SEASON_MAPS];
uniform bool seasonKnown;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
/** 没有四周那么绿的是砂石或屋顶，亮得多的是冰雪，颜色都不随季节变化 */
const vec2 LESS_GREEN = vec2(0.1, 0.4);
const vec2 ICY = vec2(0.3, 0.5);

/** 当季与影像相比变了多少，红、绿、蓝；第四项为四周有多绿。没有当季的影像处为 0 */
vec4 seasonChange(vec2 mercator, float range) {
  if (!seasonKnown) return vec4(0.0);
  int map = clamp(levelAt(range) - SEASON_LEVEL, 0, SEASON_MAPS - 1);
  vec2 at = cellFrom(seasonCenters[map], mercator, SEASON_LEVEL + map).xy;
  vec4 season = textureLod(sky, vec3(at, float(LEVELS + map)), 0.0);
  return vec4(decodeSigned(season.rgb), decodeSigned(season.aaa).r);
}

vec3 inSeason(vec3 albedo, vec4 change) {
  float bright = dot(albedo, LUMA);
  float greenness = (albedo.g - 0.5 * (albedo.r + albedo.b)) / max(1e-4, bright);
  float plants = 1.0 - smoothstep(LESS_GREEN.x, LESS_GREEN.y, change.a - greenness);
  plants *= 1.0 - smoothstep(ICY.x, ICY.y, bright);
  return albedo * exp(MOST_CHANGE * plants * change.rgb);
}
