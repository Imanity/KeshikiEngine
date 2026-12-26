in vec3 inside;
in vec3 facing;
in float bright;
flat in vec3 leafColor;
flat in vec3 barkColor;
flat in vec4 build;
#ifdef LIT
in vec3 sunOver;
in vec3 moonOver;
in vec3 lampsOver;
#endif

out vec4 color;

/** 树皮的纵裂：沿树干与绕树干各多密，每米与每圈 */
const vec2 BARK_GRAIN = vec2(1.6, 14.0);
/** 一簇叶子朝向各异，背着光的也受到一些 */
const float SCATTERED = 0.25;
/** 迎着光看时，叶子透出的光 */
const float TRANSLUCENT = 0.9;
/** 枝叶上能留住多少雪，约数 */
const float LADEN = 0.55;
/** 路灯约有这么高，照到的树冠越高越暗，米 */
const float LAMP_REACH_M = 9.0;

/** 平缓变化的随机数，0–1 */
float grain(vec2 at) {
  vec2 cell = floor(at);
  vec2 f = at - cell;
  f *= f * (3.0 - 2.0 * f);
  vec4 corners = fract(sin(vec4(0.0, 1.0, 57.0, 58.0) + dot(cell, vec2(1.0, 57.0))) * 43758.5);
  return mix(mix(corners.x, corners.y, f.x), mix(corners.z, corners.w, f.x), f.y);
}

void main() {
  vec4 seen = foliageSeen();
  vec3 direction = normalize(vec3(spot.xy, spot.z + mirrorRise));
  vec3 at = spot;
  vec3 place = inside;
#ifndef MESH
  // 画像记有各处离树干多远，光影便有前后之分
  float nearer = 2.0 * seen.b - 1.0;
  at.xy += facing.xy * nearer * CROWN_MARGIN * build.y;
  place.xy += facing.xy * nearer * CROWN_MARGIN;
#endif
  // 叶子按整个树冠的朝向受光，不逐片计算
  float middle = 0.5 + 0.5 * build.z;
  vec3 outward = normalize(vec3(place.xy, 0.3 + 0.9 * (place.z - middle) / (1.0 - middle)) + 1e-4);
  // 越往树冠里面越暗，一个个团块才分得开
  float depth = length(vec3(place.xy, (place.z - middle) / (1.0 - middle)));
  float inner = mix(1.0, mix(0.45, 1.1, smoothstep(0.35, 1.0, depth)), seen.r);
  vec3 trunk = normalize(facing + 1e-4);
#ifndef MESH
  trunk = normalize(facing + 0.8 * vec3(-facing.y, facing.x, 0.0) * dot(place.xy, vec2(-facing.y, facing.x)));
#endif
  vec3 normal = normalize(mix(trunk, outward, seen.r));

  float range = length(spot.xy);
  vec3 outside = at + normal * (0.15 + 0.0015 * range);
  float height = outside.z + dot(outside.xy, outside.xy) * CURVE;
#ifdef LIT
  vec3 sun = sunOver * besideBuildings(outside, sunDirection);
  vec3 moon = moonOver * besideBuildings(outside, moonDirection);
  vec3 lamps = lampsOver;
#else
  vec2 beams = beamIlluminance * beamPassed;
  vec3 sun = beamTo(sunDirection, beams.x, outside.xy, height, DISC_RADIUS);
  vec3 moon = beamTo(moonDirection, beams.y, outside.xy, height, DISC_RADIUS);
  vec3 lamps = lampLight(at.xy, mercatorOffset(at.xy), max(range * pixelAngle, 4.0));
#endif
  vec2 cosines = vec2(dot(normal, sunDirection), dot(normal, moonDirection));
  cosines = mix(max(vec2(0.0), cosines), vec2(1.0), SCATTERED * seen.r);

  float above = place.z * build.x;
  // 林缘的树由侧面受光
  float buried = smoothstep(0.55, 1.0, build.w) * (1.0 - smoothstep(0.5 * build.z, 1.0, place.z));
  float open = bright * inner * mix(1.0, UNDER_CANOPY, buried) * (0.6 + 0.4 * normal.z);
  float laden = 0.0;
  if (snowKnown) {
    vec2 mercator = mercatorOffset(at.xy);
    laden = LADEN * fallenSnow(mercator, levelAt(range), height) * smoothstep(-0.2, 0.7, normal.z) * bright;
  }
  lamps *= 0.5 * exp(-max(0.0, above - LAMP_REACH_M) / LAMP_REACH_M);

  vec3 bark = barkColor;
#ifdef MESH
  float around = atan(facing.y, facing.x) / 6.2832 * BARK_GRAIN.y;
  bark *= 0.55 + 0.6 * grain(vec2(around, above * BARK_GRAIN.x)) + 0.3 * grain(vec2(3.0 * around, 5.0 * above));
#endif
  vec3 albedo = mix(bark, leafColor, seen.r) * (0.4 + 0.95 * seen.g);
  albedo = mix(albedo, SNOW_ALBEDO, laden);
  vec3 illuminance = skylight * open + max(build.w, 2.0 * seen.r) * filteredLight(outside.xy, height) + lamps + (sun * cosines.x + moon * cosines.y) * inner * mix(1.0, bright, 0.5);
  vec3 light = albedo * illuminance / PI;
  vec2 against = pow(max(vec2(0.0), vec2(dot(direction, sunDirection), dot(direction, moonDirection))), vec2(6.0));
  light += TRANSLUCENT * seen.r * leafColor * vec3(1.0, 1.15, 0.6) * (sun * against.x + moon * against.y) / PI;

  Outlook outlook = lookAlong(direction, range);
  if (lowCloud.w > 0.0 && lowCloud.y > 0.0) {
    vec3 toward = vec3(direction.xy, abs(direction.z));
    outlook.cloudlight = cloudLight(0, cloudDepths.x, toward, airlight(toward, vec2(1.0)), dullAir(toward, toward.z), sampleSky(skyglow, toward).a).rgb;
  }
  Air air = airBefore(outlook, range);
  // 倒影中，第四通道供水面判断有多远，见 water.glsl；画面中则是盖住的比例，由多重采样取用
  color = vec4(min(vec3(6e4), air.light + air.left * light * exposure), mirrorRise > 0.0 ? -range : seen.a);
}
