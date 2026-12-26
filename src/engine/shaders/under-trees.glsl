// 林中的光线，地面与树共用。依赖 daylight；UNDER_CANOPY 与 FILTERED 见 core/forest/shade.ts
/** 叶子透过的光偏黄绿 */
const vec3 LEAF_FILTER = vec3(0.8, 1.1, 0.4);

/** 穿过枝叶、散在林中的日光与月光，lx */
vec3 filteredLight(vec2 offset, float height) {
  vec2 beams = beamIlluminance * beamPassed;
  return FILTERED * LEAF_FILTER * (
    max(0.0, sunDirection.z) * unshadowed(sunDirection, beams.x, offset, height)
    + max(0.0, moonDirection.z) * unshadowed(moonDirection, beams.y, offset, height)
  );
}
