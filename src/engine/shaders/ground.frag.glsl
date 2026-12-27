uniform vec2 viewport;
/** 机位在水面各级中的位置，见 snow.glsl 中的 covers */
uniform vec2 waterCenters[LEVELS];
uniform bool waterKnown;
/** 卫星影像的瓦片，以及各处用哪一块的索引：层号、比所查的级别粗几级 */
uniform sampler2DArray imagery;
uniform highp usampler2DArray imageryIndex;
/** 机位在各级索引表中的位置 */
uniform vec2 imageryHomes[IMAGERY_ZOOMS];
/** 各级索引表左上角的瓦片编号，只留低位 */
uniform ivec2 imageryOrigins[IMAGERY_ZOOMS];
/** 影像像素期望的视角；最细一级的像素间距，米 */
uniform float imageryAngle;
uniform float imagerySpacing;

out vec4 color;

/** 岩石、土壤与植被的典型反照率，没有影像时使用 */
const vec3 GROUND_ALBEDO = vec3(0.155, 0.15, 0.135);
/** EOxCloudless 的显示值 0–1 对应反射率 0–0.36，见 tools/calibrate-ground-imagery.ts */
const float REFLECTANCE_RANGE = 0.36;
/** 三个通道都接近上限的只有冰雪，实际反射率已超出影像能表示的范围 */
const vec2 SATURATED = vec2(0.85, 1.0);

// 以下为示意：影像每像素约 10 m，近看时补上更细的起伏与深浅。
// 强度按数据自身的粗糙程度取值，7 处山区的统计见 docs/rendering.md
/** 三层细节贴图各自的边长，米；互不成整倍数，看不出重复 */
const float DETAIL_TILES[3] = float[3](170.0, 23.0, 3.1);
const float DETAIL_SLOPE = 0.25;
const float DETAIL_SHADE = 0.22;
/** 视线贴着坡面时起伏互相遮挡，看上去更均匀：跨度超过像素这么多倍后逐渐减弱 */
const float GRAZING = 10.0;

// 积雪图每格 20 m 以上，雪缘的细节由影像的明暗与细节贴图推断，也是示意
/** 雪先从暗处（岩石、灌丛）露出地面；与此比较的是四周这么大范围的平均亮度，米 */
const float SURROUNDINGS_M = 120.0;
const float EDGE_BY_IMAGERY = 0.35;
const float EDGE_BY_DETAIL = 0.3;
const float EDGE_BY_STEEPNESS = 0.4;
/**
 * 林中下过雪，看到的仍多是树冠：积雪时草地的反照率约 0.75，山杨林约 0.21，针叶林约 0.13，
 * 后两者相当于露出一成到两成的雪，Betts 与 Ball 1997。
 * 影像上树林更暗，亮度以 0.078 为界时与 ESA WorldCover 最相符，见 docs/rendering.md
 */
const vec2 CANOPY = vec2(0.070, 0.086);
const float SNOW_ON_CANOPY = 0.15;

/** 水体自身的颜色取自影像，范围取大一些，不把船只与波光也当作水色，米 */
const float WATER_COLOR_M = 60.0;
/** 影像中的水面已含少许天空的反光，扣除后才是水体自身的 */
const float SURFACE_GLARE = 0.01;

/** 相邻像素的落点在地面上的间隔，米：向右、向上各一个像素 */
struct Footprint {
  vec2 across;
  vec2 along;
};

/** 某块瓦片中 within（0–1）处的反射率，第四通道为 1；没有影像处为 0 */
vec4 tileColor(ivec2 whole, vec2 within, int zoom, Footprint footprint) {
  if (any(lessThan(whole, ivec2(0))) || any(greaterThanEqual(whole, ivec2(INDEX_SIZE)))) return vec4(0.0);
  uvec2 entry = texelFetch(imageryIndex, ivec3(whole, zoom), 0).rg;
  if (entry.r == NO_TILE) return vec4(0.0);
  int up = int(entry.g);
  vec2 uv = (vec2((imageryOrigins[zoom] + whole) & ((1 << up) - 1)) + within) * exp2(-float(up));
  float size = imagerySpacing * IMAGERY_TILE_SIZE * exp2(float(zoom + up));
  vec3 shown = textureGrad(imagery, vec3(uv, float(entry.r)), footprint.across / size, footprint.along / size).rgb;
  float icy = smoothstep(SATURATED.x, SATURATED.y, min(shown.r, min(shown.g, shown.b)));
  return vec4(mix(shown * REFLECTANCE_RANGE, SNOW_ALBEDO, icy), 1.0);
}

/** 影像的反射率，第四通道为 1；没有影像处为 0 */
vec4 imageryAt(vec2 mercator, float range, Footprint footprint) {
  int zoom = clamp(int(floor(log2(range * imageryAngle / imagerySpacing))), 0, IMAGERY_ZOOMS - 1);
  vec2 tile = imageryHomes[zoom] + mercator * vec2(1.0, -1.0) * IMAGERY_TILES_PER_RADIAN * exp2(-float(zoom));
  ivec2 whole = ivec2(floor(tile));
  vec2 within = fract(tile);
  vec4 here = tileColor(whole, within, zoom, footprint);

  // 显卡不在两块瓦片之间插值，离边缘不到半个像素时由相邻的一块补上，否则近看有一道接缝
  vec2 toEdge = 0.5 - abs(within - 0.5);
  vec2 nearer = toEdge.x < toEdge.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  float width = min(length(footprint.across), length(footprint.along)) / (imagerySpacing * exp2(float(zoom)));
  float beyond = 0.5 - dot(toEdge, nearer) * IMAGERY_TILE_SIZE / max(1.0, width);
  if (beyond <= 0.0) return here;
  vec2 toward = nearer * sign(within - 0.5);
  vec4 next = tileColor(whole + ivec2(toward), mix(within, 0.5 - 0.5 * toward, nearer), zoom, footprint);
  return mix(here, next, beyond * next.a);
}

/** 比影像与高程更细的起伏：红、绿为坡度，蓝为深浅，均为 −1 到 1。远处自然趋于 0 */
vec3 roughness(vec2 offset, float pixel, Footprint footprint) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float size = DETAIL_TILES[i];
    sum += textureGrad(detail, (offset + travelled) / size, footprint.across / size, footprint.along / size).rgb * 2.0 - 1.0;
  }
  return sum * min(1.0, GRAZING * pixel / max(length(footprint.across), length(footprint.along)));
}

/** 地面被雪覆盖的比例；cover 取自积雪图 */
float snowCover(float cover, float contrast, float rough, float up) {
  float steep = smoothstep(STEEP.x, STEEP.y, up);
  // 只在有雪与无雪交界处、雪挂不住的陡坡上起作用，不凭空添上或抹去成片的雪
  float edge = 4.0 * cover * (1.0 - cover);
  cover += max(edge, steep) * EDGE_BY_IMAGERY * clamp(contrast, -1.0, 1.0)
    + edge * EDGE_BY_DETAIL * rough - EDGE_BY_STEEPNESS * steep;
  return smoothstep(0.35, 0.65, cover);
}

// 路面的种类，与 core/roads/road-line.ts 一致
const int TWO_WAY = 2;
const int ONE_WAY = 3;
/** 各种路面的反照率：无、三种沥青、没有铺装、步道、道砟。沥青新铺时约 0.05，磨旧后约 0.12，取其间；Pomerantz 等 2000 */
const vec3 ROAD_ALBEDO[7] = vec3[7](
  vec3(0.0), vec3(0.09), vec3(0.085), vec3(0.085), vec3(0.24, 0.205, 0.16), vec3(0.25, 0.245, 0.235), vec3(0.17, 0.155, 0.14)
);
/** 磨旧的标线 */
const float PAINT_ALBEDO = 0.5;
/** 标线宽度的一半，以及边线离路缘的距离，米 */
const float LINE_HALF_M = 0.075;
const float LINE_INSET_M = 0.4;
/** 像素在地面上比这更窄时，才看得出标线是否平直，米 */
const float FINE_LINES_M = 0.05;

/** 以 x 为中心、宽 width 的一段，落在 from 与 to 之间的比例 */
float overlap(float x, float width, float from, float to) {
  return max(0.0, min(x + 0.5 * width, to) - max(x - 0.5 * width, from)) / width;
}

int roadKind(ivec2 cell, int layer) {
  return int(texelFetch(covers, ivec3(cell, layer), 0).r * 255.0 + 0.5);
}

/** 路面宽度的一半，米 */
float halfWidthOf(int kind) {
  return float(kind & ((1 << KIND_SHIFT) - 1)) / WIDTH_STEPS_PER_M;
}

struct Road {
  vec3 albedo;
  /** 占这个像素的比例 */
  float share;
};
const Road OFF_ROAD = Road(vec3(0.0), 0.0);

/** 某处的路面 */
Road roadAt(vec2 mercator, Footprint footprint) {
  float narrow = min(length(footprint.across), length(footprint.along));
  vec2 cell;
  int level = roadLevel(mercator, narrow, cell);
  if (level >= ROAD_LEVELS) return OFF_ROAD;
  int layer = 2 * LEVELS + ROAD_LAYERS * level;
  ivec2 nearest = ivec2(cell);
  int kind = roadKind(nearest, layer);
  if (kind == 0) return OFF_ROAD;

  // 四周四格各属于哪条路，须分别来看，不能交给显卡插值
  ivec2 corner = ivec2(floor(cell - 0.5));
  vec2 f = cell - 0.5 - vec2(corner);
  float reach = ROAD_REACH_M * exp2(float(level));
  vec4 offsets;
  vec4 widths;
  bool alike = true;
  for (int i = 0; i < 4; i++) {
    ivec2 at = corner + ivec2(i & 1, i >> 1);
    int around = roadKind(at, layer);
    float code = 255.0 * texelFetch(covers, ivec3(at, layer + 1), 0).r;
    if (narrow < FINE_LINES_M) code += 255.0 / 256.0 * texelFetch(covers, ivec3(at, layer + 2), 0).r;
    offsets[i] = (code - 128.0) / 127.0 * reach;
    widths[i] = halfWidthOf(around);
    alike = alike && around == kind;
  }
  float spacing = roadSpacing * exp2(float(level));
  float halfWidth = halfWidthOf(kind);
  // 两条路首尾相接处，正负可能相反，相邻两格便相差很远
  alike = alike && max(max(offsets.x, offsets.y), max(offsets.z, offsets.w))
    - min(min(offsets.x, offsets.y), min(offsets.z, offsets.w)) < 1.6 * spacing;
  // 两条路之间，只有到路缘的距离是连续的
  if (!alike) offsets = abs(offsets) - widths;
  vec2 rows = mix(offsets.xz, offsets.yw, f.x);
  float x = alike ? abs(mix(rows.x, rows.y, f.y)) : mix(rows.x, rows.y, f.y) + halfWidth;
  // 距离向哪边增加，由此得知像素横跨路面多宽
  vec2 outward = vec2(mix(offsets.y - offsets.x, offsets.w - offsets.z, f.y), rows.x - rows.y) / spacing;
  float width = max(1e-3, abs(dot(outward, footprint.across)) + abs(dot(outward, footprint.along)));

  int surface = kind >> KIND_SHIFT;
  vec3 albedo = ROAD_ALBEDO[min(surface, 6)];
  bool main = surface == TWO_WAY || surface == ONE_WAY;
  if (main) {
    float edge = halfWidth - LINE_INSET_M;
    float paint = overlap(x, width, edge - LINE_HALF_M, edge + LINE_HALF_M);
    if (surface == TWO_WAY && alike) paint += overlap(x, width, -LINE_HALF_M, LINE_HALF_M);
    albedo = mix(albedo, vec3(PAINT_ALBEDO), min(1.0, paint));
  }
  return Road(albedo, overlap(x, width, -halfWidth, halfWidth));
}

/** 日或月直射到坡面的照度 */
vec3 beamOn(vec3 normal, vec3 direction, float illuminance, vec3 spot, float height, float radius) {
  float facing = dot(normal, direction);
  return facing > 0.0 ? facing * beamOnto(direction, illuminance, spot, height, radius) : vec3(0.0);
}

/** 密集的街区中，地面平均见到的天空的比例，约数 */
const float STREET_OPEN = 0.5;

/** 某处的地面 */
struct Ground {
  vec3 normal;
  /** 在高程数据中的高度，与画出的高度，都相对眼睛，米；后者已计入地面的弯曲 */
  float height;
  float drawn;
  /** 天空光照到坡面的比例 */
  float open;
  vec3 albedo;
  /** 灯光的照度，lx */
  vec3 lamps;
  /** 上方的林冠有多密，0–1 */
  float closeness;
};

/** 四周有树；林下有多荫蔽见 covers 的最后一层 */
uniform bool wooded;
/** 影像上只看得到树冠；树下是枯叶与零星的草，约数 */
const vec3 FOREST_FLOOR = vec3(0.085, 0.07, 0.042);
const float LITTER = 0.75;

const Ground PLAIN = Ground(vec3(0.0, 0.0, 1.0), 0.0, 0.0, 1.0, GROUND_ALBEDO, vec3(0.0), 0.0);

/** 宽 pixel 米的光束以 direction 方向落在坡面上的范围 */
Footprint footprintOn(vec3 normal, vec3 direction, float pixel) {
  vec3 rightward = normalize(vec3(direction.y, -direction.x, 0.0));
  vec3 upward = cross(rightward, direction);
  // 几乎与坡面平行时不再拉长
  vec3 stretched = direction / min(-0.05, dot(normal, direction));
  return Footprint(
    pixel * (rightward - stretched * dot(normal, rightward)).xy,
    pixel * (upward - stretched * dot(normal, upward)).xy
  );
}

/** pixel 为光束落到地面时的宽度，米；foot 为脚边相邻像素落点的间隔，只在 range 不超过 NEAREST_M 时使用 */
Ground groundAt(vec3 direction, vec2 offset, float range, float pixel, Footprint foot) {
  vec2 mercator = mercatorOffset(offset);
  // 倒影中的光束可能比一格还宽，改用格子不小于它的一级
  int level = levelAt(max(range, pixel * LEVEL_REACH));
  vec3 at = levelCell(mercator, level);
  vec2 slope = decodeSigned(textureLod(normals, at, 0.0).rgr).xy;
  vec3 normal = vec3(slope, sqrt(max(0.0, 1.0 - dot(slope, slope))));
  Footprint footprint = foot;
  if (range > NEAREST_M) footprint = footprintOn(normal, direction, pixel);

  vec4 seen = imageryAt(mercator, range, footprint);
  vec3 rough = roughness(offset, pixel, footprint);
  Road road = OFF_ROAD;
  if (roadsKnown) road = roadAt(mercator, footprint);
  // 路面平整，只留一点深浅
  rough.rg *= 1.0 - road.share;
  vec3 land = mix(GROUND_ALBEDO, inSeason(seen.rgb, seasonChange(mercator, range)), seen.a);
  float closeness = 0.0;
  if (wooded && level == 0) closeness = textureLod(covers, vec3(at.xy, CLOSENESS_LAYER), 0.0).r;
  land = mix(land, FOREST_FLOOR, LITTER * closeness);
  vec3 bare = mix(land, road.albedo, road.share);
  vec3 albedo = moistened(bare * (1.0 + DETAIL_SHADE * mix(1.0, 0.5, road.share) * rough.b));
  // 求影子时逐点比较高低，因此高度须取与之相同的一级，不能随光束变粗
  float height = coarseHeight(mercator, range);
  if (snowKnown) {
    float wide = max(1.0, SURROUNDINGS_M / pixel);
    vec4 around = imageryAt(mercator, range, Footprint(footprint.across * wide, footprint.along * wide));
    float contrast = seen.a * log((dot(seen.rgb, LUMA) + 0.01) / (dot(around.rgb, LUMA) + 0.01));
    // 光束很宽时，分不出一块块的雪，只有平均的比例
    float blurred = smoothstep(0.2, 0.5, pixel / (levelSpacing * exp2(float(level))));
    float cover = surveyedSnow(mercator, level);
    float snow = mix(snowCover(cover, contrast, rough.b, normal.z), cover, blurred);
    float fallen = fallenSnow(mercator, level, height);
    if (fallen > 0.0) {
      cover += (1.0 - cover) * fallen;
      // 立着树的地方，看到的已是树下的地面
      float canopy = seen.a * (1.0 - closeness) * (1.0 - road.share) * (1.0 - smoothstep(CANOPY.x, CANOPY.y, dot(around.rgb, LUMA)));
      float all = mix(snowCover(cover, contrast, rough.b, normal.z), cover, blurred);
      snow += (all - snow) * mix(1.0, SNOW_ON_CANOPY, canopy);
    }
    albedo = mix(albedo, SNOW_ALBEDO, snow);
  }
  normal = normalize(normal - vec3(rough.rg * DETAIL_SLOPE, 0.0));
  float open = clamp(dot(normal, decodeSigned(textureLod(sky, at, 0.0).rgb)), 0.0, 1.0);
  open *= mix(1.0, UNDER_CANOPY, closeness);
  return Ground(normal, height, height - dot(offset, offset) * CURVE, open, albedo, lampLight(offset, mercator, pixel), closeness);
}

/** 被日月与天空照亮的地面，已乘曝光 */
vec3 litGround(Ground ground, vec2 offset, float radius) {
  vec2 beams = beamIlluminance * beamPassed;
  float city = builtUpAt(offset);
  vec3 spot = vec3(offset, ground.drawn);
  vec3 illuminance = skylight * ground.open * mix(1.0, STREET_OPEN, city) + ground.lamps
    + beamOn(ground.normal, sunDirection, beams.x, spot, ground.height, radius)
    + beamOn(ground.normal, moonDirection, beams.y, spot, ground.height, radius);
  if (ground.closeness > 0.0) illuminance += ground.closeness * filteredLight(offset, ground.height);
  return ground.albedo * illuminance / PI * exposure;
}

/** 某处被水覆盖的比例，画成宽约一个像素的水岸。已被冰雪盖住的水面按雪地画 */
float waterShare(vec2 offset, float range, float pixel) {
  if (!waterKnown) return 0.0;
  vec2 mercator = mercatorOffset(offset);
  int level = levelAt(range);
  float cover = textureLod(covers, cellFrom(waterCenters[level], mercator, level) + vec3(0.0, 0.0, LEVELS), 0.0).r;
  float edge = clamp(0.5 * pixel / spacingAt(range), 0.03, 0.5);
  float share = smoothstep(0.5 - edge, 0.5 + edge, cover);
  if (share > 0.0 && snowKnown)
    share *= 1.0 - smoothstep(0.4, 0.6, surveyedSnow(mercator, level));
  return share;
}

/** 水面到达空气透视之前的亮度，已乘曝光；height 取自高程数据，不含潮汐，才能与四周的岸相比 */
vec3 waterLight(vec3 direction, vec2 offset, float range, float height, bool sea) {
  float pixel = range * pixelAngle;
  // 越远处的水面越向下弯，视线与它的夹角越小
  float down = max(1e-4, -direction.z - 2.0 * CURVE * range);
  vec3 toEye = normalize(vec3(-direction.xy, down));
  vec2 rightward = normalize(vec2(direction.y, -direction.x)) * pixel;
  vec2 forward = -toEye.xy / length(toEye.xy) * pixel / toEye.z;
  Wavelets wavelets = waveletsAt(offset, rightward, forward, sea);
  // 环形波只有几厘米长，不逐个画出，只使倒影模糊
  wavelets.variance += ringVariance;

  vec3 normal = normalize(vec3(-wavelets.slope, 1.0));
  float altitude = asin(clamp(dot(normal, toEye), 0.002, 1.0));
  float deviation = sqrt(0.5 * wavelets.variance);
  vec4 view = roughView(altitude, deviation);
  vec3 reflected = reflect(-toEye, normal);
  float elevation = asin(clamp(reflected.z, -1.0, 1.0)) + view.g;
  float blur = max(2.0 * deviation * sin(altitude), pixelAngle);
  float rough = smoothstep(SHARP, DIFFUSE, view.b);
  // 雨点使倒影模糊，却没有看得清的起伏；取样处逐像素错开，才不会露出粗一级影像的方格
  float shaken = rough * ringVariance / max(1e-9, wavelets.variance);
  float turn = shaken * blur * grain(gl_FragCoord.yx + 17.0);
  float raise = shaken * view.b * grain(gl_FragCoord.xy + 5.0);
  vec3 shook = vec3(reflected.xy + turn * vec2(reflected.y, -reflected.x), reflected.z);
  // 近山与远山的倒影本应互相渗透，而这里只取一处；各像素略微错开，才不会留下一道硬边
  vec3 center = atElevation(reflected, elevation);
  vec3 toShore = rough > 0.0 ? atElevation(center, asin(center.z) + rough * view.b * grain(gl_FragCoord.xy)) : center;
#ifdef DRAFT
  Shore shore = Shore(0.0, 1e6);
#else
  Shore shore = findShore(offset, height, toShore, view.b, asin(toShore.z) - asin(center.z));
#endif
  vec2 landing = offset + toShore.xy * shore.distance;
  float away = length(landing);

  Mirrored upper = mirroredSky(atElevation(shook, elevation + raise + view.b), blur, range, away);
  Mirrored lower = mirroredSky(atElevation(shook, elevation + raise - view.b), blur, range, away);
  vec3 mirrored = 0.5 * (upper.light + lower.light);
  // 岸边的建筑挡在山前
#ifndef DRAFT
  float share = shore.share * (1.0 - 0.5 * (upper.share + lower.share));
  if (share > 0.0) {
    float width = max(pixel, shore.distance * max(blur, view.b));
    // 高程在岸线处是渐变的，常先碰到还算作湖面的一格；往岸上再取一点，否则照出的是湖水的颜色
    if (waterShare(landing, away, width) > 0.0) landing += normalize(toShore.xy) * 2.0 * spacingAt(away);
    Ground ground = groundAt(toShore, landing, away, width, footprintOn(vec3(0.0, 0.0, 1.0), toShore, width));
    // 光束很宽时，落点有明有暗，影子也随之模糊
    float shadowEdge = mix(DISC_RADIUS, 0.3, rough);
    Outlook outlook = lookUp(toShore);
    Air air = airBefore(outlook, shore.distance);
    // 没入云里的山，倒影中也看不到
    mirrored = mirrored - 0.5 * shore.share * opacity(outlook, shore.distance) * (upper.rear + lower.rear)
      + share * (air.light + air.left * litGround(ground, landing, shadowEdge));
  }
#endif

  vec2 beams = beamIlluminance * beamPassed;
  vec3 sun = beamTo(sunDirection, beams.x, offset, height, DISC_RADIUS);
  vec3 moon = beamTo(moonDirection, beams.y, offset, height, DISC_RADIUS);
  // 射入水中又散射出来的光，决定水体自身的颜色
  Footprint wide = footprintOn(vec3(0.0, 0.0, 1.0), -toEye, max(pixel, WATER_COLOR_M));
  vec4 seen = imageryAt(mercatorOffset(offset), range, wide);
  vec3 body = max(vec3(0.002), mix(GROUND_ALBEDO * 0.2, seen.rgb, seen.a) - SURFACE_GLARE);
  vec3 illuminance = skylight + sun * max(0.0, sunDirection.z) + moon * max(0.0, moonDirection.z);
  vec3 water = view.r * mirrored + (1.0 - view.r) * body * illuminance / PI * exposure
    + exposure * (glint(toEye, sunDirection, sun, wavelets, view.a)
      + glint(toEye, moonDirection, moon, wavelets, view.a));
  if (sea && breakers > 0) {
    vec2 foam = foamAt(wavelets, offset, rightward, forward);
    vec3 lit = illuminance / PI * exposure;
    water = mix(water, THIN_ALBEDO * lit, foam.x) + (THICK_ALBEDO - THIN_ALBEDO) * lit * foam.y;
  }
  return water;
}

/** 某处地面或水面自身的亮度，不计其间的空气，已乘曝光；第四通道为它的距离，海面随潮汐而变 */
vec4 shade(vec3 direction, vec2 heading, float range, Footprint foot) {
  vec2 offset = heading * range;
  float pixel = range * pixelAngle;
  // 仰望时看不到水面：高程不准，河岸的坡面上也会标着水
  float share = 0.0;
  if (surveyed && direction.z < -2.0 * CURVE * range) share = waterShare(offset, range, pixel / max(0.05, -direction.z));
  vec3 light = vec3(0.0);
  if (share < 1.0) {
    Ground ground = PLAIN;
    if (surveyed) ground = groundAt(direction, offset, range, pixel, foot);
    // 脚边画的多是平坡，与高程不同；影子须接得上立在坡上的楼与树
    if (range < NEAREST_M) ground.drawn = range * direction.z / max(1e-6, length(direction.xy));
    light = (1.0 - share) * litGround(ground, offset, DISC_RADIUS);
  }
  if (share > 0.0) {
    float height = coarseHeight(mercatorOffset(offset), range);
    bool sea = abs(height + eyeElevation) < SEA_BAND_M;
    // 海面随潮汐涨落；脚边的湖面与河面也不随平坡倾斜。落点随之移动，快要移到岸上时仍留在原处
    if (sea || range < NEAREST_M) {
      float level = sea ? seaLevel : min(height, -0.5 * eyeHeight);
      float shifted = planeRange(atan(direction.z, length(direction.xy)), level);
      float beyond = shifted + 2.0 * spacingAt(shifted);
      if (waterShare(heading * beyond, beyond, pixel) > 0.5) {
        range = shifted;
        offset = heading * shifted;
      }
    }
    light += share * waterLight(direction, offset, range, height, sea);
  }
  return vec4(light, range);
}

/** 加上其间的空气与云；第四通道为不透明的程度，亮度已按它折算 */
vec4 throughAir(vec4 shaded, Outlook outlook) {
  Air air = airBefore(outlook, shaded.a);
  return vec4(min(vec3(6e4), air.light + air.left * shaded.rgb), opacity(outlook, shaded.a));
}

/** 深度缓冲中的值，由近到远为 0–1；与 placed.glsl 一致，才能同建筑比较远近 */
float depthAt(vec3 direction, float distance) {
  return 1.0 - NEAREST_DEPTH_M / (distance * (dot(direction, viewBasis[2]) + k));
}

void main() {
  vec3 direction = normalize(pixelDirection(gl_FragCoord.xy / viewport));
  float horizontal = length(direction.xy);
  vec2 heading = direction.xy / max(horizontal, 1e-6);
  float altitude = atan(direction.z, horizontal);
  vec2 reach = rangeBounds(heading, altitude);
  Sight sight = Sight(reach.x, 0.0, 0.0);
  // 云挡在一切地面之前时，不必再找落点与着色
  bool buried = isBuried(direction, sight.range);
  if (surveyed && !buried) sight = findGround(heading, altitude, pixelAngle);
  // 脚边的坡面并非取自高程数据，落点的间隔只能由相邻像素求得；山脊处相邻像素相距太远，不能用于别处
  vec2 spot = heading * sight.range;
  Footprint foot = Footprint(dFdx(spot), dFdy(spot));
  // 坡顶的相邻像素已落到远处，间隔以平坡上的两倍为限
  float longest = 2.0 * pixelAngle * (eyeHeight + sight.range * sight.range / eyeHeight);
  foot.across *= min(1.0, longest / max(length(foot.across), 1e-6));
  foot.along *= min(1.0, longest / max(length(foot.along), 1e-6));
  vec4 far = vec4(vec3(0.0), sight.range);
  if (!buried) far = shade(direction, heading, sight.range, foot);
  vec4 near = vec4(0.0);
#ifdef DRAFT
  sight.share = 0.0;
#else
  // 取山脊朝向机位的一侧；脊顶处的法线已混入背面，会描出一道暗边
  if (sight.share > 0.0) {
    float brink = sight.ridge < NEAREST_M ? 0.95 * sight.ridge : max(NEAREST_M, sight.ridge - spacingAt(sight.ridge));
    // foot 由身后远处的落点求得，按远近折算
    float nearer = min(1.0, brink / sight.range);
    near = shade(direction, heading, brink, Footprint(foot.across * nearer, foot.along * nearer));
  }
#endif
  // 视线没有落在地面上时，far 为离地最近处，山脊可能更远
  Outlook outlook = lookAlong(direction, max(far.a, near.a));
  color = throughAir(far, outlook);
  if (sight.share > 0.0) color = mix(color, throughAir(near, outlook), sight.share);
  // 水面的落点已移到真实的水位，立在水中之物才会恰好没到那里
  float seen = sight.share > 0.5 ? sight.ridge : far.a;
  // 天际线以下已由 ground-layer.ts 写为 0，须比它大才画得上
  gl_FragDepth = max(1e-6, depthAt(direction, seen / max(horizontal, 1e-6)));
}
