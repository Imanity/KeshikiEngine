// 水面：倒影、日月的光路与波浪。波浪与反射率的依据见 core/water/
/** 各波的波矢量（弧度/米，东、北）、坡度振幅、此刻的相位；由长到短，坡度相等 */
uniform vec4 waves[WAVES];
/** 每个波在曝光抹平之前的坡度方差 */
uniform float waveVariance;
/** 海面上的涌浪，写法同上，以及每个波在曝光抹平之前的坡度方差 */
uniform vec4 swellWaves[SWELLS];
uniform float swellVariance;
/** 海面上外来的余波中，涌浪以外的部分 */
uniform float calmVariance;
/** 起伏的图案高于 x 处有白沫，高于 y 处浓而白；见 core/water/whitecaps.ts */
uniform vec2 foamLevels;
/** 曝光期间白沫的图案还剩多少起伏 */
uniform float foamLasting;
/** 最长的几个波才会破碎，翻出白沫；没有白沫时为 0 */
uniform int breakers;
/** 雨点激起的环形波的坡度方差，见 core/water/rain-rings.ts */
uniform float ringVariance;
/** 湖泊与河流上最长的波 */
uniform float inlandWavenumber;
/** 见 core/water/rough-surface.ts */
uniform sampler2D roughSurface;
/** 潮汐涨落后的海面，相对眼睛，米 */
uniform float seaLevel;
/** 走过的路，向东、向北，米；水波与地面的细纹据此留在原处 */
uniform vec2 travelled;
/** 画面上下颠倒后的天空，见 mirror.ts */
uniform sampler2D mirror;
uniform vec2 mirrorSize;
/** 海拔在此范围内的水面视为海，随潮汐涨落 */
const float SEA_BAND_M = 1.5;
/** 波峰约每四个波长弯曲一次：弯曲的波矢量在垂直、平行于波矢量方向上所占的比例，以及相位摆动的幅度 */
const vec2 BEND = vec2(0.23, 0.11);
const float BENT = 1.6;
/** 弯曲处的坡面更陡，据此缩小，使坡度的方差不变 */
const float BEND_SCALE = inversesqrt(1.0 + 0.5 * BENT * BENT * dot(BEND, BEND));

/** 比水面高出这么多的才是岸，免得被高程的误差当作障碍 */
const float SHORE_RISE_M = 1.0;
/** 每步的距离按此倍数加长：倒影清晰时，与模糊时。步子大了会跨过湖边的小山 */
const vec2 MIRROR_STRIDE = vec2(1.05, 1.3);
/** 清晰时也能由一格走到 60 km 外 */
const int MIRROR_STEPS = 150;
/** 反射光线散开不到这么大的角度时，倒影按清晰的来找，弧度 */
const float SHARP = 0.01;
/** 离地的角度小于此值时，才可能在两步之间漏掉一座山 */
const float NARROW = 0.05;
/** 散开这么大时，倒影已没有细节，弧度 */
const float DIFFUSE = 0.06;

/**
 * 画面以外的倒影没有画出，沿用边缘的颜色到这么远，以画面的一半计：晴天与阴天。
 * 晴空各方向的亮度算得准，不必多借；阴天只有整个天空的平均，贴近地平线的云比它暗，换过去会露出一道亮边。
 * 阴天也只向左右多借：同一高度的云亮度相近，上下则不同，画面上缘若是楼上的灯，还会在水面染出一片光
 */
const vec2 BORROWED = vec2(0.2, 1.0);

/** 与 core/water/rough-surface.ts 一致 */
float fresnel(float cosine) {
  const float SQUARED = REFRACTIVE_INDEX * REFRACTIVE_INDEX;
  float refracted = sqrt(SQUARED - 1.0 + cosine * cosine);
  float across = (cosine - refracted) / (cosine + refracted);
  float along = (refracted - SQUARED * cosine) / (refracted + SQUARED * cosine);
  return 0.5 * (across * across + along * along);
}

struct Wavelets {
  vec2 slope;
  /** 分辨不出的波浪的坡度方差，两个方向合计 */
  float variance;
  /** 离波峰的远近，波峰为正；各波合计，方差约为 1 */
  float crest;
  /** crest 中看得清的部分占多少（方差之比） */
  float crested;
};

/** 加上一个波的 share；variance 为它在曝光抹平之前的坡度方差，number 使各波弯曲的位置错开。返回（看得清的坡度，相位） */
vec2 addWave(inout Wavelets sum, vec4 wave, float variance, float share, float number, vec2 offset, vec2 across, vec2 along) {
  // 每像素相位前进的弧度；每个像素只取样一次，到 π（两个像素一个波）时须大致滤净，否则会叠出网纹
  vec2 turn = vec2(dot(wave.xy, across), dot(wave.xy, along));
  float slope = wave.z * exp(-dot(turn, turn) / 5.0);
  // 波峰并非无限长的直线：沿途左右弯曲，相当于把每个波展宽成一小束方向
  vec2 bend = BEND.x * vec2(-wave.y, wave.x) + BEND.y * wave.xy;
  float swing = dot(bend, offset + travelled) + 2.4 * number;
  vec2 local = wave.xy + BENT * bend * cos(swing);
  float phase = dot(wave.xy, offset + travelled) + BENT * sin(swing) + wave.w;
  sum.slope += share * slope * BEND_SCALE * local / length(wave.xy) * cos(phase);
  sum.variance += share * max(0.0, variance - 0.5 * slope * slope);
  return vec2(slope, phase);
}

/** 一个像素内看得清的波浪取其平均坡度，其余归入粗糙程度；Bruneton 等 2010 的做法 */
Wavelets waveletsAt(vec2 offset, vec2 across, vec2 along, bool sea) {
  Wavelets result = Wavelets(vec2(0.0), 0.0, 0.0, 0.0);
  float shortest = min(length(across), length(along));
  for (int i = 0; i < WAVES; i++) {
    vec4 wave = waves[i];
    float wavenumber = length(wave.xy);
    if (wavenumber * shortest > 5.0) {
      result.variance += waveVariance * float(WAVES - i);
      break;
    }
    float fetched = sea ? 1.0 : smoothstep(0.5, 1.5, wavenumber / inlandWavenumber);
    vec2 added = addWave(result, wave, waveVariance, fetched, float(i), offset, across, along);
    if (i < breakers) {
      result.crest += added.x * sin(added.y);
      result.crested += 0.5 * added.x * added.x;
    }
  }
  if (sea) {
    result.variance += calmVariance;
    if (swellVariance > 0.0)
      for (int i = 0; i < SWELLS; i++) addWave(result, swellWaves[i], swellVariance, 1.0, float(i) + 0.5, offset, across, along);
  }
  if (breakers > 0) {
    float whole = float(breakers) * waveVariance;
    result.crest /= sqrt(whole);
    result.crested /= whole;
  }
  return result;
}

/** 与 core/water/whitecaps.ts 一致 */
float exceedance(float x) {
  float z = abs(x) * sqrt(0.5);
  float t = 1.0 / (1.0 + 0.47047 * z);
  float tail = 0.5 * t * (0.3480242 + t * (-0.0958798 + t * 0.7478556)) * exp(-z * z);
  return x < 0.0 ? 1.0 - tail : tail;
}

/** 白沫的图案所用的两层细节贴图各自的边长（米）与份额 */
const vec2 FOAM_TILES = vec2(61.0, 7.3);
const vec2 FOAM_SHARES = vec2(0.6, 0.4);
/** 图案中波峰所占的份额，其余来自贴图 */
const float FOAM_ON_CRESTS = 0.5;
/** 贴着水面看去，露出来的多是波峰，不会把很长一段海面抹匀：跨度以像素宽度的这么多倍为限 */
const float FOAM_GRAZING = 10.0;

/** 贴图抹匀到 span（与边长之比）后剩余的方差；实测拟合 */
float textureLeft(float span) {
  float size = span / 0.034;
  return 0.93 / (1.0 + size * size);
}

/**
 * 白沫覆盖的比例，与其中浓而白的比例。形状为示意，平均的比例取自实测：
 * 图案按正态分布，高出一定程度处为白沫；分辨不出的起伏按概率计，因此远近的平均不变。
 */
vec2 foamAt(Wavelets wavelets, vec2 offset, vec2 across, vec2 along) {
  vec2 spans = vec2(length(across), length(along));
  float narrow = min(spans.x, spans.y);
  float span = narrow * sqrt(min(FOAM_GRAZING, max(spans.x, spans.y) / narrow));
  vec2 at = offset + travelled;
  float pattern = 0.0;
  float left = 0.0;
  for (int i = 0; i < 2; i++) {
    float share = span / FOAM_TILES[i];
    // 指定层级而不用梯度：各向异性取样在核显上使整屏海面慢四分之一，没有白沫时也跳不过
    float value = textureLod(detail, (i == 0 ? at : at.yx) / FOAM_TILES[i], log2(max(1.0, share * DETAIL_SIZE))).b;
    pattern += sqrt(FOAM_SHARES[i]) * 3.0 * (2.0 * value - 1.0);
    left += FOAM_SHARES[i] * textureLeft(share);
  }
  float height = sqrt(FOAM_ON_CRESTS) * wavelets.crest + sqrt((1.0 - FOAM_ON_CRESTS) * foamLasting) * pattern;
  float blurred = 1.0 - FOAM_ON_CRESTS * wavelets.crested - (1.0 - FOAM_ON_CRESTS) * foamLasting * left;
  vec2 margins = (foamLevels - height) / sqrt(max(1e-3, blurred));
  return vec2(exceedance(margins.x), exceedance(margins.y));
}

/** 反射率、反射光线抬高的角度、散开的角度、波面朝向视线的面积 */
vec4 roughView(float altitude, float deviation) {
  return sampleTable(roughSurface, vec2(sqrt(max(0.0, altitude) / (0.5 * PI)), deviation / ROUGHEST));
}

/** 射向水平以下的光线会在邻近的波面上再反射一次，折回上方 */
vec3 atElevation(vec3 direction, float elevation) {
  elevation = clamp(abs(elevation), 0.002, 0.5 * PI);
  return vec3(normalize(direction.xy) * cos(elevation), sin(elevation));
}

/** 每个像素各不相同的数，−0.5 到 0.5，相邻的像素相差较大；Jimenez 2014 */
float grain(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))) - 0.5;
}

/** 倒影中看不出有楼时，至多取几点 */
const int MOST_PROBES = 24;

/** 某一方向的天空与建筑，亮度已乘曝光 */
struct Mirrored {
  vec3 light;
  /** 其中来自岸后的部分：山的倒影只挡住它。天空常比建筑亮得多，连同建筑一起按比例压暗，边缘便会剩下一圈亮边 */
  vec3 rear;
  /** 建筑挡在岸前的比例 */
  float share;
};

/**
 * 天空与建筑在某一方向的倒影；blur 为横向散开的角度，away 与 shore 为水面这一点与倒影中的岸的距离。
 * 光线到了水面才折向上方，画在镜面中的楼若离得更近，其实不在光线经过之处。
 */
Mirrored mirroredSky(vec3 direction, float blur, float away, float shore) {
  // 离画面太远时没有倒影可用，只取平均的亮度
  vec3 average = mix(exposedSky(direction), skylight / PI * exposure, cloudiness);
  vec3 seen = vec3(direction.xy, -direction.z) * viewBasis;
  if (k + seen.z <= 0.0) return Mirrored(average, average, 0.0);
  vec2 spot = seen.xy / ((k + seen.z) * halfExtent);
  vec2 outside = (abs(spot) - 1.0) / vec2(mix(BORROWED.x, BORROWED.y, cloudiness), BORROWED.x);
  float inside = 1.0 - smoothstep(0.0, 1.0, max(outside.x, outside.y));
  if (inside <= 0.0) return Mirrored(average, average, 0.0);
  float cells = max(1.0, blur * mirrorSize.y / (2.0 * halfExtent.y));
  vec2 at = spot * 0.5 + 0.5;
  vec4 detail = textureLod(mirror, at, log2(cells));
  // 建筑的距离记为负数，见 building.frag.glsl；这里已与四周天空的 0 平均
  float averaged = max(0.0, -detail.a);
  vec3 whole = mix(average, detail.rgb, inside);
  if (averaged <= 0.0) return Mirrored(whole, whole, 0.0);
  // 在平均的范围内任取几点，看各处本来的距离，才分得清是远处楼的一角，还是近处的一整面墙。
  // 楼只占一角时常常落空，须多取几点，否则亮着灯的楼的倒影四周会有一圈黑边。
  // 倒影清晰时只取双线性插值的那四格，各占多少便是准确的
  bool sharp = cells <= 1.0;
  vec2 corner = at * mirrorSize - 0.5;
  vec2 jitter = vec2(grain(gl_FragCoord.xy + 31.0), grain(gl_FragCoord.yx + 47.0));
  float found = 0.0;
  float beyond = 0.0;
  float covered = 0.0;
  /** 岸后各点的亮度之和，以及份额 */
  vec4 open = vec4(0.0);
  for (int i = 0; i < MOST_PROBES && (i < 4 || (!sharp && found == 0.0)); i++) {
    vec2 side = vec2(i & 1, i >> 1);
    vec2 shares = mix(1.0 - fract(corner), fract(corner), side);
    // Roberts 2018 的 R2 序列，取多少点都分布得均匀
    vec2 aside = (2.0 * fract(jitter + float(i) * vec2(0.7548777, 0.5698403)) - 1.0) * cells;
    float weight = sharp ? shares.x * shares.y : 1.0;
    vec2 cell = sharp ? floor(corner) + side : at * mirrorSize + aside;
    vec4 texel = texelFetch(mirror, ivec2(clamp(cell, vec2(0.0), mirrorSize - 1.0)), 0);
    float building = -texel.a;
    if (building <= 0.0 || building > shore) open += weight * vec4(texel.rgb, 1.0);
    else covered += weight * (sharp ? 1.0 : min(1.0, averaged / building));
    if (building <= 0.0) continue;
    found += weight;
    beyond += weight * smoothstep(0.9, 1.0, building / away);
  }
  // 仍然落空的，楼只占一成以下，由此估计它的远近
  if (found == 0.0) {
    whole = mix(average, detail.rgb, inside * smoothstep(0.01, 0.03, averaged / away));
    return Mirrored(whole, whole, 0.0);
  }
  inside *= beyond / found;
  float share = sharp ? covered : covered / found;
  whole = mix(average, detail.rgb, inside);
  vec3 rear = (1.0 - share) * (open.a > 0.0 ? open.rgb / open.a : detail.rgb);
  return Mirrored(whole, min(whole, mix(average, rear, inside)), inside * share);
}

/** 倒影中的岸与山 */
struct Shore {
  /** 挡住倒影的比例 */
  float share;
  /** 离水面这一点的距离，米 */
  float distance;
};

/** 光线在 clear 处还在地面以上，到 blocked 处已在地面以下，逐次减半找出山坡的位置 */
float slopeBetween(Beam beam, float clear, float blocked) {
  for (int i = 0; i < 6; i++) {
    float middle = 0.5 * (clear + blocked);
    if (beamAt(beam, middle).x > 0.0) clear = middle;
    else blocked = middle;
  }
  return blocked;
}

/** 光线在 from 与 to 之间离地面最近的一处，黄金分割 */
float nearestBetween(Beam beam, float from, float to) {
  for (int i = 0; i < 5; i++) {
    float low = mix(from, to, 0.382);
    float high = mix(from, to, 0.618);
    if (beamAt(beam, low).x < beamAt(beam, high).x) to = high;
    else from = low;
  }
  return 0.5 * (from + to);
}

/** 从水面沿反射方向寻找岸与山；spread 为反射光线散开的角度，shift 为 direction 比散开的中心高出的角度 */
Shore findShore(vec2 offset, float height, vec3 direction, float spread, float shift) {
  float rough = smoothstep(0.0, DIFFUSE, spread);
  Beam beam = beamFrom(offset, height, direction, 4.0 * rough);
  float stride = mix(MIRROR_STRIDE.x, MIRROR_STRIDE.y, rough);
  float blur = max(2.0 * spread, pixelAngle);
  float t = spacingAt(length(offset));
  /** 前一步、再前一步的（距离，离地的角度） */
  vec2 previous = vec2(0.0, 1e3);
  vec2 beforeThat = previous;
  float lowest = 1e3;
  float closest = t;
  float hit = -1.0;
  for (int i = 0; i < MIRROR_STEPS; i++) {
    vec2 here = beamAt(beam, t);
    if (here.y > highest || lowest - shift < -blur) break;
    if (here.x < lowest && here.y - here.x * t > height + SHORE_RISE_M) {
      lowest = here.x;
      closest = t;
      if (here.x <= 0.0 && hit < 0.0) hit = slopeBetween(beam, previous.x, t);
    }
    // 倒影清晰时，步子可能刚好跨过一座小山，须在离地最近处细查
    if (spread < SHARP && previous.y < beforeThat.y && previous.y <= here.x && previous.y < NARROW) {
      float peak = nearestBetween(beam, beforeThat.x, t);
      vec2 there = beamAt(beam, peak);
      if (there.x <= 0.0 && there.y - there.x * peak > height + SHORE_RISE_M)
        return Shore(1.0, slopeBetween(beam, beforeThat.x, peak));
    }
    if (hit > 0.0 && spread < SHARP) return Shore(1.0, hit);
    beforeThat = previous;
    previous = vec2(t, here.x);
    // 离地面还高时，山坡再陡也不会立刻碰到
    t *= max(stride, 1.0 + here.x / STEEPEST);
  }
  // 大步可能跨过山顶，在最接近处的前后逐次减半地细查；倒影越清晰，查得越细
  float reach = stride;
  int halvings = lowest < 0.1 ? (spread < SHARP ? 6 : 3) : 0;
  for (int i = 0; i < halvings; i++) {
    reach = sqrt(reach);
    float middle = closest;
    for (int side = 0; side < 2; side++) {
      t = side == 0 ? middle / reach : middle * reach;
      vec2 here = beamAt(beam, t);
      if (here.x < lowest && here.y - here.x * t > height + SHORE_RISE_M) {
        lowest = here.x;
        closest = t;
      }
    }
  }
  if (hit < 0.0 && lowest <= 0.0) hit = slopeBetween(beam, closest / stride, closest);
  return Shore(1.0 - smoothstep(-blur, blur, lowest - shift), hit > 0.0 ? hit : closest);
}

/** 日月在水面的反光，已乘曝光。坡度按正态分布，Cox 与 Munk 1954；波面互相遮挡的修正见 Smith 1967 */
vec3 glint(vec3 toEye, vec3 toLight, vec3 light, Wavelets wavelets, float facingEye) {
  vec3 middle = normalize(toEye + toLight);
  if (toLight.z <= 0.0 || middle.z <= 0.0) return vec3(0.0);
  // 日月本身的大小也使反光散开：均匀圆面每个方向的方差为半径²/4，坡度又是角度的一半
  float variance = 0.5 * wavelets.variance + DISC_RADIUS * DISC_RADIUS / 16.0;
  vec2 needed = -middle.xy / middle.z - wavelets.slope;
  float density = exp(-0.5 * dot(needed, needed) / variance) / (2.0 * PI * variance);
  float facingLight = roughView(asin(toLight.z), sqrt(variance)).a;
  float visible = facingEye + toEye.z * (facingLight / toLight.z - 1.0);
  float upright = middle.z * middle.z;
  return light * fresnel(dot(toEye, middle)) * density / (4.0 * upright * upright * max(1e-4, visible));
}
