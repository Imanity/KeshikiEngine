// 眼睛与景物之间的空气与低云。依赖 clouds、terrain 与 daylight
/** 低云的底与顶，相对眼睛，米；其中的衰减系数，1/m；云量。没有低云或高度不明时云量为 0 */
uniform vec4 lowCloud;
/** 低云随风移动的距离，米 */
uniform vec2 lowCloudDrift;
/** 红、绿、蓝见 core/terrain/surface-noise.ts，第四通道为云顶的起伏，见 core/weather/cloud-tops.ts */
uniform sampler2D detail;

/** 一条视线遇到的低云 */
struct Cloud {
  /** 由多远到多远，米；没有遇到时 from 为 ENDLESS */
  float from;
  float to;
  /** 有云的程度，0–1 */
  float share;
  /** 由表面往里逐渐变浓：走过 1 / rising 米后达到最浓 */
  float rising;
};

/** 朝某个方向看去的空气与低云，与景物的远近无关，因此每个像素只算一次 */
struct Outlook {
  /** 空气与云自身的亮度，已乘曝光。在低云之下或之中时后者为 0：山融入身后已画好的云，见 opacity */
  vec3 airlight;
  vec3 cloudlight;
  Cloud cloud;
  /** 视线的水平分量 */
  float across;
};

/** 眼睛到景物之间的光，已乘曝光，以及景物的光剩下的比例 */
struct Air {
  vec3 light;
  vec3 left;
};

/** 视线落在云海上的位置 */
struct Top {
  float distance;
  /** 一个像素所跨的范围，米 */
  float reach;
  float billow;
  /** 有云的程度；没有落在云上时为 0 */
  float share;
};

/** 比任何景物都远，米 */
const float ENDLESS = 1e6;
const Cloud NO_CLOUD = Cloud(ENDLESS, ENDLESS, 0.0, 0.0);
const Top NO_TOP = Top(ENDLESS, 0.0, 0.0, 0.0);
/** 景物的光只剩这么多时便看不出来 */
const float HIDDEN = 2e-3;
/** 远处融入多高处的天空，以仰角的正弦计 */
const vec2 AIR_HEIGHT = vec2(0.002, 0.02);

// 云顶的起伏是示意：预报只给出平均高度
/** 起伏的幅度，米；不超过云厚的一半 */
const float RELIEF_M = 260.0;
/** 云顶贴图铺满的范围，米：成片的高低、一团团的云、近看时的细节。互不成整倍数，看不出重复 */
const vec3 TOP_TILES = vec3(61000.0, 13700.0, 2900.0);
const vec3 TOP_SHARES = vec3(0.4, 0.47, 0.13);
/** 云缝的边缘有多宽，以云量计；边缘比云顶低多少，米 */
const float GAP_EDGE = 0.25;
const float GAP_DEPTH_M = 160.0;
/** 一个像素跨过这么大的范围时，云缝逐渐分辨不出，只按云量计，米 */
const vec2 GAP_BLUR = vec2(400.0, 3000.0);
/** 远处的起伏分辨不出，逐渐当作平面，米 */
const vec2 FLAT_RANGE = vec2(3e4, 9e4);
const int SEA_STEPS = 20;
const int REFINEMENTS = 3;
const int HILL_STEPS = 10;
const float HILL_STRIDE = 2.1;
/** 山影的边缘在云上过渡的角度，弧度 */
const float HILL_EDGE = 0.01;
/** 求交时假定的坡度，决定一步能跨多远 */
const float TOP_SLOPE = 0.6;
/** 由云的表面往里这么深，才完全变浓，米。云底比云顶更散乱 */
const float TOP_FADE_M = 30.0;
const float BASE_FADE_M = 300.0;

/** 视线到达高出眼睛 level 处的地面距离，米；够不到时为 −1。slope 为视线的坡度 */
float reachLevel(float slope, float level) {
  float inside = slope * slope + 4.0 * CURVE * level;
  if (level < 0.0) return slope < 0.0 && inside > 0.0 ? 2.0 * level / (slope - sqrt(inside)) : -1.0;
  return 2.0 * level / max(1e-6, slope + sqrt(inside));
}

/** 云顶在某处的高低，0–1，不含细节；reach 为一个像素所跨的范围，米 */
float swells(vec2 at, float reach) {
  vec2 uv = at - lowCloudDrift;
  vec2 level = log2(max(vec2(1.0), reach * DETAIL_SIZE / TOP_TILES.xy));
  return TOP_SHARES.x * textureLod(detail, uv / TOP_TILES.x, level.x).a
    + TOP_SHARES.y * textureLod(detail, uv.yx / TOP_TILES.y, level.y).a
    + TOP_SHARES.z * 0.5;
}

/** 同上，含细节 */
float billows(vec2 at, float reach) {
  float level = log2(max(1.0, reach * DETAIL_SIZE / TOP_TILES.z));
  return swells(at, reach) + TOP_SHARES.z * (textureLod(detail, (at - lowCloudDrift) / TOP_TILES.z, level).a - 0.5);
}

/** 某处有云的程度，0–1 */
float cloudedAt(float billow) {
  // 三层图案叠加后不再均匀分布，向中间收拢；拉开后面积才与云量相当
  float spread = 0.5 + 1.45 * (billow - 0.5);
  float edge = (1.0 - lowCloud.w) * (1.0 + GAP_EDGE) - GAP_EDGE;
  return smoothstep(edge, edge + GAP_EDGE, spread);
}

/** 云顶相对眼睛的高度，米 */
float topAt(float billow, float relief) {
  return lowCloud.y - relief * (1.0 - billow) - GAP_DEPTH_M * (1.0 - cloudedAt(billow));
}

/** 日或月照在云顶上反射出来的光。多次散射使背光处也透着亮，迎着光看时更亮 */
vec3 litTop(vec3 source, vec3 beam, vec3 normal, vec3 direction, float open) {
  if (beam.g <= 0.0) return vec3(0.0);
  float height = max(0.0, source.z);
  float facing = max(0.0, mix(height, dot(normal, source), 0.6));
  float albedo = 1.0 - cloudTransmission(cloudDepths.x, max(LOWEST_COSINE, height));
  // 单次散射，前向的尖峰按 Joseph、Wiscombe 与 Weinman 1976 的 δ 近似并入直射光
  const float G = ASYMMETRY_CLOUD / (1.0 + ASYMMETRY_CLOUD);
  float phase = (1.0 - G * G) / (4.0 * PI * pow(1.0 + G * G - 2.0 * G * dot(direction, source), 1.5));
  float once = phase * facing / (facing + max(0.05, -direction.z));
  return beam * open * (albedo * facing / PI + 0.5 * once);
}

/** 从某处云顶望向日月，没有被山挡住的程度。云里的多次散射会化开影子的边缘，不必像地面那样细找 */
float pastHills(vec3 source, vec2 at, float height) {
  Beam beam = beamFrom(at, height, source, 4.0);
  float away = 1.5 * spacingAt(length(at));
  float clear = 1.0;
  for (int i = 0; i < HILL_STEPS; i++) {
    vec2 here = beamAt(beam, away);
    if (here.y > highest) break;
    clear = min(clear, here.x);
    away *= HILL_STRIDE;
  }
  return smoothstep(-HILL_EDGE, HILL_EDGE, clear);
}

/** 从某处云顶望向日月，没有被更高的云挡住的程度 */
float openTo(vec3 source, vec2 at, float height, float relief, float reach) {
  if (source.z > 0.7) return 1.0;
  vec2 toward = normalize(source.xy);
  float climb = max(0.0, source.z) / length(source.xy);
  float open = 1.0;
  float away = 220.0;
  for (int i = 0; i < 3; i++) {
    float gap = height + climb * away - topAt(swells(at + toward * away, max(reach, 0.4 * away)), relief);
    open = min(open, smoothstep(-0.4, 0.3, gap / away));
    away *= 2.6;
  }
  return mix(0.4, 1.0, open);
}

/** 云顶起伏的幅度，米；from 为视线到达平均云顶的距离 */
float reliefAt(float from) {
  return min(RELIEF_M, 0.5 * (lowCloud.y - lowCloud.x)) * (1.0 - smoothstep(FLAT_RANGE.x, FLAT_RANGE.y, from));
}

/** 俯视云海时视线落在何处，只找 farthest 米以内的；slope 为视线的坡度 */
Top findTop(vec2 heading, float slope, float farthest) {
  float from = reachLevel(slope, lowCloud.y);
  if (from < 0.0 || from > farthest) return NO_TOP;
  float relief = reliefAt(from);
  float lowest = lowCloud.y - relief - GAP_DEPTH_M;

  float hit = from;
  float reach = 0.0;
  /** 视线入云前后的（距离，离云顶的高度） */
  vec2 above = vec2(from, 0.0);
  vec2 below = vec2(0.0);
  int refined = 0;
  for (int i = 0; i < SEA_STEPS && refined <= REFINEMENTS; i++) {
    float level = slope * hit + CURVE * hit * hit;
    // 贴着云顶看时，一个像素沿视线方向跨得很远，取两个方向的折中
    reach = hit * pixelAngle / sqrt(max(0.02, -slope));
    float gap = level - topAt(swells(heading * hit, reach), relief);
    if (gap <= 0.0) below = vec2(hit, gap);
    else above = vec2(hit, gap);
    if (below.x > 0.0) {
      // 云缝的边缘很陡，逐次逼近才不会留下一道道横纹
      refined++;
      hit = mix(above.x, below.x, above.y / max(1e-3, above.y - below.y));
    } else if (level < lowest || hit > farthest) return NO_TOP;
    else hit += max(gap / (TOP_SLOPE - min(0.0, slope)), 0.008 * hit);
  }
  float billow = billows(heading * hit, reach);
  float clouded = mix(cloudedAt(billow), lowCloud.w, smoothstep(GAP_BLUR.x, GAP_BLUR.y, reach));
  // 云缝，或一直没有落在云上
  if (clouded < 0.01) return NO_TOP;
  return Top(hit, reach, billow, clouded);
}

/** 云海到达眼睛的亮度，已乘曝光 */
vec3 topLight(Top top, vec3 direction, vec2 heading, float slope, vec3 airlight) {
  float relief = reliefAt(reachLevel(slope, lowCloud.y));
  vec2 at = heading * top.distance;
  float height = topAt(top.billow, relief);
  float span = max(35.0, 1.5 * top.reach);
  vec3 normal = normalize(vec3(
    height - topAt(billows(at + vec2(span, 0.0), top.reach), relief),
    height - topAt(billows(at + vec2(0.0, span), top.reach), relief),
    span
  ));
  // 入夜以后才需要计月光
  bool night = sunDirection.z < -0.05;
  vec3 source = night ? moonDirection : sunDirection;
  vec2 beams = beamIlluminance * beamPassed;
  vec3 beam = unshadowed(source, night ? beams.y : beams.x, at, height);
  if (surveyed && beam.r > 0.0) beam *= pastHills(source, at, height);
  vec3 light = litTop(source, beam, normal, direction, openTo(source, at, height, relief, top.reach));
  float transmitted = cloudTransmission(cloudDepths.x, DIFFUSE_COSINE);
  // 低处被四周的云挡住一部分天空
  light += (1.0 - transmitted) * skylight / PI * mix(0.55, 1.05, top.billow);
  // 脚下城镇的灯光由下方透上来，薄处更亮
  light += LAMP_COLOR * sampleSky(skyglow, direction).a * transmitted / (1.0 - transmitted) * mix(1.4, 0.7, top.billow);
  return mix(airlight, light * exposure, exp(-haze * top.distance));
}

Cloud cloudBelow(Top top, vec3 direction) {
  return Cloud(top.distance, ENDLESS, top.share, max(0.02, -direction.z) / TOP_FADE_M);
}

/** 在低云之下或之中：远处的山没入云里 */
Cloud cloudVeil(vec3 direction, float slope) {
  float from = lowCloud.x > 0.0 ? reachLevel(slope, lowCloud.x) : 0.0;
  float to = reachLevel(slope, lowCloud.y);
  float bottom = reachLevel(slope, min(-1.0, lowCloud.x));
  if (lowCloud.x < 0.0 && bottom > 0.0) to = min(to, bottom);
  float rising = lowCloud.x > 0.0 ? max(0.02, direction.z) / BASE_FADE_M : ENDLESS;
  return Cloud(from, to, lowCloud.w, rising);
}

/** 到 limit 米处为止，光穿过云后剩下的比例；across 为视线的水平分量 */
float throughCloud(Cloud cloud, float across, float limit) {
  float inside = max(0.0, min(limit, cloud.to) - cloud.from) / across;
  return 1.0 - cloud.share * min(1.0, inside * cloud.rising) * (1.0 - exp(-lowCloud.z * inside));
}

/**
 * limit 米以外的景物是否已被云雾完全遮住，不必再算。
 * 不能先求出 lookAlong 的结果留到着色之后：它长期占着寄存器，没有云时也使集成显卡每帧多花约 12 ms。
 */
bool isBuried(vec3 direction, float limit) {
  if (lowCloud.w <= 0.0) return false;
  float across = max(1e-4, length(direction.xy));
  float slope = direction.z / across;
  Cloud cloud;
  if (lowCloud.y > 0.0) cloud = cloudVeil(direction, slope);
  else cloud = cloudBelow(findTop(direction.xy / across, slope, limit), direction);
  return throughCloud(cloud, across, limit) < HIDDEN;
}

/** 景物连同它前面的空气与云有多不透明；其余部分露出身后天空中的云 */
float opacity(Outlook outlook, float limit) {
  return lowCloud.y > 0.0 ? throughCloud(outlook.cloud, outlook.across, limit) : 1.0;
}

/**
 * 远处逐渐融入同方位地平线附近的天空；日月被山挡住时，其间的空气也在阴影里。
 * 紧贴地平线的远楼取它背后的天空：其间的空气只是整条视线的一段，不会比背后更亮。
 * 不计脚下的云海。
 */
Outlook lookUp(vec3 direction) {
  float height = clamp(direction.z, AIR_HEIGHT.x, AIR_HEIGHT.y);
  vec3 low = normalize(vec3(direction.xy, height));
  Outlook outlook;
  outlook.airlight = mix(exposedSky(low, clearance), dullAir(low, direction.z), shroud);
  outlook.across = max(1e-4, length(direction.xy));
  outlook.cloudlight = vec3(0.0);
  outlook.cloud = NO_CLOUD;
  if (lowCloud.w > 0.0 && lowCloud.y > 0.0) outlook.cloud = cloudVeil(direction, direction.z / outlook.across);
  return outlook;
}

/** 同上，计入 farthest 米以内的云海 */
Outlook lookAlong(vec3 direction, float farthest) {
  Outlook outlook = lookUp(direction);
  if (lowCloud.w <= 0.0 || lowCloud.y > 0.0) return outlook;
  float slope = direction.z / outlook.across;
  vec2 heading = direction.xy / outlook.across;
  Top top = findTop(heading, slope, farthest);
  if (top.share <= 0.0) return outlook;
  outlook.cloud = cloudBelow(top, direction);
  outlook.cloudlight = topLight(top, direction, heading, slope, outlook.airlight);
  return outlook;
}

/** 景物在 limit 米以外时，其间的空气与云；limit 为水平距离。得到的光须按 opacity 与身后的天空混合 */
Air airBefore(Outlook outlook, float limit) {
  vec3 left = exp(-haze * limit);
  float through = throughCloud(outlook.cloud, outlook.across, limit);
  return Air((1.0 - through) * outlook.cloudlight + through * (1.0 - left) * outlook.airlight, through * left);
}
