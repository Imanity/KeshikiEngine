// 建筑的外墙与屋顶。轮廓与高度取自地图数据，窗户、材质与窗灯都是示意；
// 定义了 PHOTOGRAPHED 时为实测的城市模型，外观取自航拍照片，只有窗灯与反光是示意
/** 亮着灯的窗所占的比例：住宅与办公楼 */
uniform vec2 litShares;
/** 地标的夜间照明亮着时为 1 */
uniform vec2 landmarkLamps;

#ifdef PHOTOGRAPHED
uniform sampler2D photo;
in vec2 photoAt;
flat in vec3 photoGain;
#endif

in vec3 facing;
flat in vec4 tint;
in vec2 pane;
flat in vec2 traits;
flat in vec4 lamp;
out vec4 color;

/** 外墙样式，与 core/buildings/massing.ts 一致 */
const int CURTAIN = 2;
const int GLASS_PANE = 3;
/** 有路灯的桥面，照度与地面上的干道相当，lx */
const int DECK = 4;
const float DECK_LUX = 15.0;

/** 四周没有雪的地面，与 ground.frag.glsl 一致 */
const float AROUND_ALBEDO = 0.15;
/** 四周地面的反照率，计入积雪 */
vec3 aroundAlbedo;
/** 街道两侧的楼互相遮挡，越低处见到的天空越少：地面处的比例，与不再受遮挡的高度，米 */
const vec2 STREET_CANYON = vec2(0.45, 25.0);
/** 路灯的高度，与墙前街道的远近，米 */
const float LAMP_HEIGHT_M = 10.0;
const float STREET_M = 2.0;
/**
 * 玻璃正对着看时的反射率。双层玻璃有四个面，每面 ρ = 0.043（折射率 1.52），
 * 往复反射合计 4ρ/(1+3ρ) = 0.15；镀膜的幕墙更高，0.25 为经验值。
 */
const vec2 GLASS = vec2(0.15, 0.25);
/** 白天由窗外望进去的反照率：敞开的，与拉上窗帘的；后者占的比例 */
const vec2 INDOORS = vec2(0.03, 0.25);
const float CURTAINED = 0.25;
/** 各块玻璃的朝向略有出入，标准差，弧度 */
const float WARP = 0.006;
/** 窗框的宽度，米 */
const float FRAME_M = 0.07;
/** 楼层之间的接缝宽，米，以及它变暗的程度 */
const vec2 SEAM = vec2(0.12, 0.25);

/** 0–1 的随机数。Dave Hoskins, Hash without Sine */
float chance(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

/** 间隔为 1、开口在 opening 之间的条纹，在宽 width 的范围内开口所占的比例 */
float stripes(float x, vec2 opening, float width) {
  vec2 ends = x + vec2(-0.5, 0.5) * width;
  vec2 whole = floor(ends);
  vec2 passed = whole * (opening.y - opening.x) + clamp(ends - whole, opening.x, opening.y);
  return (passed.y - passed.x) / width;
}

/** 玻璃中映出的天空与对面的楼 */
vec3 reflectedScene(vec3 direction) {
  vec3 around = aroundAlbedo * skylight / PI * exposure;
  vec3 above = mix(exposedSky(direction, clearance), skylight / PI * exposure, cloudiness);
  // 贴近水平的方向上，多半是别的楼
  return mix(around, above, smoothstep(-0.02, 0.25, direction.z));
}

/** 日或月在玻璃上的反光；各块玻璃的朝向不一，合起来散开成一小片 */
vec3 flash(vec3 reflected, vec3 toLight, vec3 light) {
  float variance = 4.0 * WARP * WARP + DISC_RADIUS * DISC_RADIUS;
  float apart = 2.0 * (1.0 - dot(reflected, toLight));
  return light * exp(-0.5 * apart / variance) / (2.0 * PI * variance);
}

/**
 * 某个房间的灯光，以一般的亮度为 1；share 为亮灯的比例。
 * 远处一个像素里有许多房间，便以 2^level 见方的一片为单位，这一片或许全暗，或许亮着几盏：
 * 若直接取平均，整面墙都会均匀地发亮，看不出是一扇扇窗。
 */
vec3 roomLight(vec2 room, float level, float share, vec2 warmth) {
  vec3 id = vec3(floor(room * exp2(-level)), traits.y * 4096.0 + level);
  float some = 1.0 - pow(1.0 - share, exp2(2.0 * level));
  float lit = step(chance(id), some) * share / max(some, 1e-4);
  float cool = smoothstep(warmth.x, warmth.y, chance(id + 41.0));
  return lit * mix(0.4, 1.6, chance(id + 17.0)) * mix(WARM_LAMP, COOL_LAMP, cool);
}

/** 窗内的灯光，cd/m²；cell 为第几扇窗，width 为一个像素内左右、上下各有几扇 */
vec3 lamplight(vec2 cell, vec2 width, bool office) {
  float busy = mix(0.5, 1.5, chance(vec3(traits.y * 97.0, 3.0, 5.0)));
  float share = min(0.95, (office ? litShares.y : litShares.x) * busy);
  // 办公室的灯成片地开关，多为冷色
  vec2 size = office ? vec2(6.0, 1.0) : vec2(1.0);
  vec2 warmth = office ? vec2(-0.5, 0.7) : vec2(0.3, 0.9);
  vec2 room = floor(cell / size);
  float level = clamp(log2(2.0 * max(width.x / size.x, width.y / size.y)), 0.0, 6.0);
  vec3 light = mix(
    roomLight(room, floor(level), share, warmth),
    roomLight(room, floor(level) + 1.0, share, warmth),
    fract(level)
  );
  return light * (office ? OFFICE_WINDOW : HOME_WINDOW);
}

/** 一层楼、一个开间中窗的位置：左右与上下 */
vec4 windowShape(bool office) {
  if (office) return vec4(0.03, 0.97, 0.12, 0.97);
  float kind = fract(traits.y * 5.3);
  float wide = fract(traits.y * 13.7);
  // 横贯的长窗、落地窗、普通的窗
  if (kind < 0.2) return vec4(0.02, 0.98, 0.32, 0.8);
  if (kind < 0.5) return vec4(0.5 - 0.3 - 0.1 * wide, 0.5 + 0.3 + 0.1 * wide, 0.1, 0.82);
  return vec4(0.5 - 0.18 - 0.12 * wide, 0.5 + 0.18 + 0.12 * wide, 0.3, 0.8);
}

/** 浅色的墙与屋顶也很少反射更多的光 */
const float MOST_ALBEDO = 0.85;

/** 照片中的反照率；没有照片时第四通道为 0 */
vec4 photographed() {
#ifdef PHOTOGRAPHED
  return vec4(min(vec3(MOST_ALBEDO), texture(photo, photoAt).rgb * photoGain), 1.0);
#else
  return vec4(0.0);
#endif
}

/** 受光的墙面：反照率 × 照度 / π，未乘曝光 */
vec3 facade(vec3 direction, vec3 normal, vec3 illuminance, vec3 sun, vec3 moon, vec4 real) {
  int style = int(round(tint.a * 255.0));
  bool office = style >= CURTAIN;
  // 几乎侧对眼睛的墙，相邻像素可以差到无穷大，不设上限就会算出一片刺眼的白
  vec2 width = clamp(fwidth(pane), 1e-4, 1e4);
  vec2 cell = floor(pane);
  float blur = max(width.x, width.y);

  vec4 shape = windowShape(office);
  // 地面以下是地基或码头，没有窗
  float aboveGround = step(0.0, pane.y);
  float opening = aboveGround * stripes(pane.x, shape.xy, width.x) * stripes(pane.y, shape.zw, width.y);
  // 开间约 3.5 m；窗框沿四周与正中
  vec2 rim = FRAME_M / vec2(3.5, traits.x);
  float glazed = aboveGround * stripes(pane.y, shape.zw + vec2(rim.y, -rim.y), width.y)
    * (stripes(pane.x, vec2(shape.x + rim.x, 0.5 - 0.5 * rim.x), width.x)
      + stripes(pane.x, vec2(0.5 + 0.5 * rim.x, shape.y - rim.x), width.x));

  float seam = stripes(pane.y, vec2(0.0, SEAM.x / traits.x), width.y);
  vec3 wall = tint.rgb * (1.0 - SEAM.y * seam) * illuminance / PI;
  vec3 frame = vec3(0.35) * illuminance / PI;

  vec2 tilt = vec2(chance(vec3(cell, 7.0)), chance(vec3(cell, 11.0))) - 0.5;
  // 照片中的窗与示意的窗不在同一位置，不能看出一格格的反光
  tilt *= 3.5 * WARP * (1.0 - smoothstep(0.5, 2.0, blur)) * (1.0 - real.a);
  vec3 reflected = reflect(direction, normalize(normal + tilt.x * vec3(-normal.y, normal.x, 0.0) + vec3(0.0, 0.0, tilt.y)));
  float base = office ? GLASS.y : GLASS.x;
  float reflectance = base + (1.0 - base) * pow(1.0 - clamp(-dot(direction, normal), 0.0, 1.0), 5.0);
  float drawn = mix(step(chance(vec3(cell, traits.y * 512.0)), CURTAINED), CURTAINED, smoothstep(0.4, 1.2, blur));
  // 幕墙内多是半透的卷帘，差别较小
  float indoors = mix(INDOORS.x, INDOORS.y, office ? 0.3 * drawn : drawn);
  vec3 mirrored = reflectance * (reflectedScene(reflected) / exposure + flash(reflected, sunDirection, sun) + flash(reflected, moonDirection, moon));
  float mirroring = mix(glazed, (shape.y - shape.x) * (shape.w - shape.z), real.a);
  vec3 body = wall * (1.0 - opening) + frame * (opening - glazed) + glazed * (1.0 - reflectance) * indoors * illuminance / PI;
  // 地标的玻璃按模型的颜色，窗框也已另外建出；只有夜里亮着的一格格是示意
  if (style == GLASS_PANE) {
    mirroring = aboveGround;
    body = (1.0 - reflectance) * tint.rgb * illuminance / PI;
  }
  return mix(body, real.rgb * illuminance / PI, real.a) + mirroring * mirrored
    + glazed * (1.0 - reflectance) * lamplight(cell, width, office);
}

/** 地标的夜间照明。灯多在下方与塔身的平台上，朝下的面最亮，朝上的最暗 */
vec3 floodlight(vec3 normal, float above) {
  // 存满的是彻夜亮着的灯，整个构件都照到
  float lit = lamp.a > 0.999 ? landmarkLamps.y : landmarkLamps.x * step(lamp.a * HIGHEST_LAMP_M, above);
  return lit * lamp.rgb * lamp.rgb * MOST_LAMP_LUX * (1.0 - 0.6 * normal.z);
}

/** 四周的地面被雪覆盖的比例，屋顶与它相同 */
float snowAround(float range, float height) {
  if (!snowKnown) return 0.0;
  vec2 mercator = mercatorOffset(spot.xy);
  int level = levelAt(range);
  float cover = surveyedSnow(mercator, level);
  cover += (1.0 - cover) * fallenSnow(mercator, level, height);
  return smoothstep(0.35, 0.65, cover);
}

void main() {
  vec3 direction = seenAlong();
  vec3 normal = normalize(facing);
  float range = length(spot.xy);

  // 沿法线略微移开，免得墙面落在自己的影子里
  vec3 outside = spot + normal * (0.4 + 0.0015 * range);
  float height = outside.z + dot(outside.xy, outside.xy) * CURVE;
  vec2 beams = beamIlluminance * beamPassed;
  vec2 cosines = max(vec2(0.0), vec2(dot(normal, sunDirection), dot(normal, moonDirection)));
  vec3 sun = cosines.x > 0.0 ? beamTo(sunDirection, beams.x, outside.xy, height, DISC_RADIUS) : vec3(0.0);
  vec3 moon = cosines.y > 0.0 ? beamTo(moonDirection, beams.y, outside.xy, height, DISC_RADIUS) : vec3(0.0);

  float above = pane.y * traits.x;
  float open = 0.5 + 0.5 * normal.z;
  if (normal.z < 0.1) open *= mix(STREET_CANYON.x, 1.0, smoothstep(0.0, STREET_CANYON.y, above));
  float snow = snowAround(range, height);
  aroundAlbedo = mix(vec3(AROUND_ALBEDO), SNOW_ALBEDO, snow);
  vec3 bounced = (0.5 - 0.5 * normal.z) * aroundAlbedo * skylight;
  bool deck = int(round(tint.a * 255.0)) == DECK;
  vec3 lamps = deck ? DECK_LUX * lampsLit * LAMP_COLOR : vec3(0.0);
  // 路灯照亮墙脚，越高处越暗；取墙前街道上的照度
  if (normal.z < 0.1 && above < 5.0 * LAMP_HEIGHT_M) {
    vec2 street = outside.xy + STREET_M * normal.xy;
    lamps = 0.5 * exp(-max(0.0, above) / LAMP_HEIGHT_M) * lampLight(street, mercatorOffset(street), range * pixelAngle);
  }
  vec3 illuminance = skylight * open + bounced + lamps + floodlight(normal, above) + sun * cosines.x + moon * cosines.y;
  vec4 real = photographed();
  vec3 light = tint.a > 0.0 && !deck
    ? facade(direction, normal, illuminance, sun, moon, real)
    : mix(tint.rgb, real.rgb, real.a) * illuminance / PI;
  light = mix(light, SNOW_ALBEDO * illuminance / PI, snow * smoothstep(STEEP.y, STEEP.x, normal.z));

  Outlook outlook = lookAlong(direction, range);
  // 第四通道已有他用，不能像地面那样与身后的天空混合，因此另算云的亮度，与 clouds.frag.glsl 相同
  if (lowCloud.w > 0.0 && lowCloud.y > 0.0) {
    vec3 toward = vec3(direction.xy, abs(direction.z));
    outlook.cloudlight = cloudLight(0, cloudDepths.x, toward, airlight(toward, vec2(1.0)), dullAir(toward, toward.z), sampleSky(skyglow, toward).a).rgb;
  }
  Air air = airBefore(outlook, range);
  // 第四通道供水面判断倒影中的建筑有多远，见 water.glsl
  color = vec4(min(vec3(6e4), air.light + air.left * light * exposure), -range);
}
