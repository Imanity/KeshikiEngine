// 近来的雨雪在地面留下的：潮湿与新雪。推算见 core/weather/ground-history.ts
/** 影像之后的新雪在各海拔覆盖地面的比例，由海平面起每 FRESH_STEP_M 一项 */
uniform vec4 freshSnow[FRESH_ROWS / 4];
/** 潮湿的地面所占的比例 */
uniform float wetness;

float freshRow(int row) {
  return freshSnow[row >> 2][row & 3];
}

/** 新雪在某一海拔覆盖地面的比例 */
float freshSnowAt(float elevation) {
  float row = clamp(elevation / FRESH_STEP_M, 0.0, float(FRESH_ROWS) - 1.001);
  return mix(freshRow(int(row)), freshRow(int(row) + 1), fract(row));
}

/** 地面潮湿后的反照率，见 core/water/wet-surface.ts */
vec3 moistened(vec3 albedo) {
  return mix(albedo, FILM_PASSED * albedo / (1.0 - FILM_TRAPPED * albedo), wetness);
}
