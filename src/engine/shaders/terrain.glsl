// 由视线求地面点，并从各级地形中取样。编码见 core/terrain/ground-levels.ts，常数由 terrain-uniforms.ts 注入
/** 各方向上地面距离的范围，见 core/terrain/skyline.ts；末几行为视高度，见 terrain-uniforms.ts */
uniform sampler2D bounds;
/** 各级地形，由近到远；海拔相对载入时机位的地面，米 */
uniform highp sampler2DArray heights;
uniform sampler2DArray normals;
/** 天空矢量，与法线点乘得到天空光照到坡面的比例 */
uniform sampler2DArray sky;
/** 机位在各级中的位置，像素 */
uniform vec2 levelCenters[LEVELS];
/** 最近一级的像素间距，米，此后逐级加倍 */
uniform float levelSpacing;
/** 机位纬度的正弦、余弦 */
uniform vec2 latitude;
/** 卯酉圈与子午圈的曲率半径，米 */
uniform vec2 curvature;
/** 眼睛离脚下地面的高度、相对各级地形高度零点的高度、到地心的距离，米。走开以后，脚下不再是零点 */
uniform float eyeHeight;
uniform float eyeLevel;
uniform float eyeRadius;
/** 眼前以实测高程铺过的一块：机位以东、以北的西、南、东、北四边，米；没有时东边在西边以西 */
uniform vec4 surveyedPatch;
/** 地面附近光线弯曲的程度，见 core/terrain/skyline.ts */
uniform float bending;
/** 四周最高处相对眼睛的高度，米 */
uniform float highest;

/** 这个距离以内由着色器自行插值，米 */
const float FINE_RANGE = 400.0;
/** 求交时假定山坡对视线的坡度不超过此值，据此决定一步能跨多远；更陡的岩壁由最小步长兜底 */
const float STEEPEST = 1.5;
const int SIGHT_STEPS = 64;
/** 眼前不是平坡时，每步至少走已走距离的这么多，再多用这些步便能走出 NEAREST_M */
const float NEAR_STRIDE = 0.2;
const int NEAR_STEPS = 24;
/** 前后两步之间离地的角度落在这么多个像素以内时，才值得细查有没有掠过山脊。眼前一步跨过的角度大得多 */
const float RIDGE_DOUBT = 6.0;
const float NEAR_RIDGE_DOUBT = 60.0;
/** 投影：每步的距离按此倍数加长，36 步可由一格走到 60 km 外 */
const float SHADOW_STRIDE = 1.25;
const int SHADOW_STEPS = 36;
/** 光线离山头不到这么大的角度时，才需要细查 */
const float SHADOW_DOUBT = 0.05;
const float SECANT_M = 10000.0;
/** 高程误差约 1 m，起步处距地面点约一格半，相当于这么大的角度；不扣除时平坡上会出现噪点 */
const float SHADOW_BIAS = 0.008;
/** 地面下弯与光线弯曲合计，沿途每米² 下沉的米数 */
#define CURVE ((1.0 - bending) / (2.0 * EARTH_RADIUS_M))

/** 法线等有正负的量以 128 为 0 */
vec3 decodeSigned(vec3 code) {
  return code * (255.0 / 127.0) - (128.0 / 127.0);
}

// 地面距离所张的地心角不超过 0.063 弧度，近处小到 1e-6；显卡的三角函数只保证绝对误差，
// 在眼前会现出台阶，因此用级数，相对误差小于 1e-6
float smallSine(float angle) {
  return angle * (1.0 - angle * angle / 6.0);
}
/** 1 − cos */
float smallVersine(float angle) {
  return 0.5 * angle * angle * (1.0 - angle * angle / 12.0);
}

/** 机位以东、以北若干米处，在墨卡托地图上的偏移，弧度。与 core/terrain/geodesy.ts 一致 */
vec2 mercatorOffset(vec2 offset) {
  vec2 angle = offset / curvature;
  float theta = max(length(angle), 1e-12);
  vec2 toward = angle / theta;
  float s = smallSine(theta);
  float versed = smallVersine(theta);
  // 只用差值计算，避免相近的大数相减
  float climb = latitude.y * s * toward.y - latitude.x * versed;
  float t = climb / (1.0 - latitude.x * (latitude.x + climb));
  float isometric = abs(t) < 0.05 ? t * (1.0 + t * t / 3.0) : 0.5 * log((1.0 + t) / (1.0 - t));
  float q = s * toward.x / (latitude.y * (1.0 - versed) - latitude.x * s * toward.y);
  return vec2(abs(q) < 0.05 ? q * (1.0 - q * q / 3.0) : atan(q), isometric);
}

/** 某一距离上使用的级别：该级的窗口还没有用尽 */
int levelAt(float range) {
  return clamp(int(ceil(log2(range / (LEVEL_REACH * levelSpacing)))), 0, LEVELS - 1);
}

/** 某一距离上高程数据的间距，米 */
float spacingAt(float range) {
  return levelSpacing * exp2(float(levelAt(range)));
}

/** 墨卡托偏移 → 某一级纹理中的坐标；center 为机位在其中的位置，像素 */
vec3 cellFrom(vec2 center, vec2 mercator, int level) {
  float scale = PIXELS_PER_RADIAN * exp2(-float(level));
  return vec3((center + mercator * vec2(scale, -scale)) / LEVEL_SIZE, float(level));
}

vec3 levelCell(vec2 mercator, int level) {
  return cellFrom(levelCenters[level], mercator, level);
}

/** 某处的海拔，相对眼睛。硬件插值的权重只有 8 位，在眼前会现出台阶，由此代替 */
float fineHeight(vec3 cell) {
  vec2 position = cell.xy * LEVEL_SIZE - 0.5;
  ivec3 corner = ivec3(floor(position), 0);
  vec2 f = fract(position);
  vec4 h = vec4(
    texelFetch(heights, corner, 0).r, texelFetch(heights, corner + ivec3(1, 0, 0), 0).r,
    texelFetch(heights, corner + ivec3(0, 1, 0), 0).r, texelFetch(heights, corner + ivec3(1, 1, 0), 0).r
  );
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y) - eyeLevel;
}

/** 某处的海拔，相对眼睛 */
float coarseHeight(vec2 mercator, float range) {
  return textureLod(heights, levelCell(mercator, levelAt(range)), 0.0).r - eyeLevel;
}

float heightAt(vec2 offset, float range) {
  vec2 mercator = mercatorOffset(offset);
  float height;
  if (range > FINE_RANGE) height = coarseHeight(mercator, range);
  else height = fineHeight(levelCell(mercator, levelAt(range)));
  return height;
}

/** 某个方位上，从脚下连到 NEAREST_M 处的平坡的坡度 */
float plainSlope(vec2 heading) {
  return (heightAt(heading * NEAREST_M, NEAREST_M) + eyeHeight) / NEAREST_M;
}

/**
 * 画出来的地面，相对眼睛的高度。全球高程分不清脚边的起伏，还可能混着楼高，
 * NEAREST_M 以内因此当作坡度为 slope 的平坡；以实测高程铺过的一块照实画出，边缘渐变。
 * 与 core/terrain/foreground.ts 一致。求交时反复用到，只取一处高程，否则编译要多花几秒
 */
float groundHeight(vec2 offset, float range, float slope) {
  float height = heightAt(offset, range);
  if (range >= NEAREST_M) return height;
  vec4 inside = vec4(offset - surveyedPatch.xy, surveyedPatch.zw - offset);
  float share = smoothstep(0.0, PATCH_FADE_M, min(min(inside.x, inside.y), min(inside.z, inside.w)));
  return mix(slope * range - eyeHeight, height, share);
}

/** 视线在地面距离 range 处的高度，相对眼睛；计入地球曲率与大气折射。与 core/terrain/skyline.ts 的 apparentAltitude 互逆 */
float sightHeight(float altitude, float range) {
  float theta = range / EARTH_RADIUS_M;
  float q = tan(altitude - 0.5 * bending * theta) * smallSine(theta) + smallVersine(theta);
  return eyeRadius * q / (1.0 - q);
}

/** 某个方位上最近的地面（edge 为 0）或天际线（edge 为 1）的视高度 */
float edgeAltitude(int azimuth, int edge) {
  ivec2 at = ivec2(azimuth, RELIEF_ROWS + 2 * edge);
  vec4 code = vec4(texelFetch(bounds, at, 0).rg, texelFetch(bounds, at + ivec2(0, 1), 0).rg);
  return (dot(code * 255.0, exp2(vec4(-8.0, -16.0, -24.0, -32.0))) - 0.5) * PI;
}

/** 这个方向上地面最近与最远可能在哪里 */
vec2 rangeBounds(vec2 heading, float altitude) {
  int count = textureSize(bounds, 0).x;
  float azimuth = fract(atan(heading.x, heading.y) / (2.0 * PI)) * float(count);
  int left = int(azimuth) % count;
  int right = (left + 1) % count;
  float foot = mix(edgeAltitude(left, 0), edgeAltitude(right, 0), fract(azimuth));
  float top = mix(edgeAltitude(left, 1), edgeAltitude(right, 1), fract(azimuth));
  // 抗锯齿时，边缘像素的中心可能高过天际线
  float height = clamp((altitude - foot) / max(top - foot, 1e-7), 0.0, 1.0);
  ivec2 nearest = ivec2(fract(azimuth) < 0.5 ? left : right, int(0.5 + height * float(RELIEF_ROWS - 1)));
  return NEAREST_M * exp(texelFetch(bounds, nearest, 0).rg * LOG_RANGE);
}

/** 视线落在何处 */
struct Sight {
  float range;
  /** 视线贴着某道山脊越过时，山脊的距离，以及它占这个像素的比例 */
  float ridge;
  float share;
};

struct Gaze {
  vec2 heading;
  float altitude;
  /** 眼前平坡的坡度 */
  float slope;
};

/** 视线离地面的高度，米；为负时已在地面以下 */
float clearanceAt(Gaze gaze, float range) {
  return sightHeight(gaze.altitude, range) - groundHeight(gaze.heading * range, range, gaze.slope);
}

/** 视线离地面的高度所张的角度 */
float gapAt(Gaze gaze, float range) {
  return clearanceAt(gaze, range) / range;
}

/** 在 from 与 to 之间找出视线离地面最近处，黄金分割 */
float closestApproach(Gaze gaze, float from, float to) {
  for (int i = 0; i < 4; i++) {
    float low = mix(from, to, 0.382);
    float high = mix(from, to, 0.618);
    if (gapAt(gaze, low) < gapAt(gaze, high)) to = high;
    else from = low;
  }
  return 0.5 * (from + to);
}

/** 在视线入地前后的两点之间求交点，两点均为（距离，离地高度）。高度沿直坡线性变化，角度则不然 */
float crossing(Gaze gaze, vec2 above, vec2 below) {
  float range = below.x;
  for (int i = 0; i < 3; i++) {
    range = mix(above.x, below.x, above.y / (above.y - below.y));
    vec2 middle = vec2(range, clearanceAt(gaze, range));
    if (middle.y > 0.0) above = middle;
    else below = middle;
  }
  return range;
}

/** 视线到达高度为 level 的水面处的距离；水面随地球弯曲，看不到水面时取视线离它最近处 */
float planeRange(float altitude, float level) {
  float slope = tan(altitude);
  float inside = slope * slope + 4.0 * CURVE * level;
  return inside > 0.0 && slope < 0.0 ? 2.0 * level / (slope - sqrt(inside)) : max(0.0, -slope) / (2.0 * CURVE);
}

/** 求视线与地面的交点；pixel 为像素的视角 */
Sight findGround(vec2 heading, float altitude, float pixel) {
  Gaze gaze = Gaze(heading, altitude, plainSlope(heading));
  // 眼前有以实测高程铺过的一块
  bool rugged = surveyedPatch.z > surveyedPatch.x;
  float fall = gaze.slope - tan(altitude);
  // 眼前是平坡时，交点可以直接求出
  if (!rugged && fall * NEAREST_M > eyeHeight) return Sight(eyeHeight / fall, 0.0, 0.0);

  // 浮雕是沿途取样插值而来的，前后各多留一格
  vec2 reach = rangeBounds(heading, altitude);
  float start = max(NEAREST_M, reach.x - spacingAt(reach.x));
  // 浮雕不含 NEAREST_M 以内。坡度不超过 STEEPEST 时，走这么远还不会触地
  float near = rugged ? min(5.0, eyeHeight / max(0.3, STEEPEST - tan(altitude))) : start;
  float far = reach.y + spacingAt(reach.y);

  Sight sight = Sight(far, 0.0, 0.0);
  float range = near;
  /** 前一步、再前一步的（距离，离地的角度） */
  vec2 previous = vec2(near, 1e9);
  vec2 beforeThat = previous;
  float smallest = 1e9;
  float stride = max(0.5 * levelSpacing, 0.004 * start);
  int steps = rugged ? SIGHT_STEPS + NEAR_STEPS : SIGHT_STEPS;
  for (int i = 0; i < steps; i++) {
    float gap = gapAt(gaze, range);
    if (gap <= 0.0) {
      sight.range = previous.y > 1e8 ? range
        : crossing(gaze, vec2(previous.x, previous.y * previous.x), vec2(range, gap * range));
      return sight;
    }
    if (gap < smallest) {
      smallest = gap;
      sight.range = range;
    }
    // 刚越过一处离地最近的地方：可能是一道山脊，也可能其实已经触地
    if (previous.y < beforeThat.y && previous.y <= gap && previous.y < (previous.x < NEAREST_M ? NEAR_RIDGE_DOUBT : RIDGE_DOUBT) * pixel) {
      float ridge = closestApproach(gaze, beforeThat.x, range);
      float clear = gapAt(gaze, ridge);
      if (clear <= 0.0) {
        vec2 above = vec2(beforeThat.x, clearanceAt(gaze, beforeThat.x));
        sight.range = crossing(gaze, above, vec2(ridge, clear * ridge));
        return sight;
      }
      float share = 1.0 - clear / pixel;
      if (share > sight.share) {
        sight.ridge = ridge;
        sight.share = share;
      }
    }
    if (range >= far) break;
    beforeThat = previous;
    previous = vec2(range, gap);
    if (range < NEAREST_M) {
      range = min(NEAREST_M, range + max(gap * range / STEEPEST, NEAR_STRIDE * range));
      continue;
    }
    if (range < start) {
      range = start;
      previous = beforeThat = vec2(range, 1e9);
      continue;
    }
    // 贴着坡面掠过时每步很短，逐渐放长才走得完
    range = min(far, range + max(gap * range / STEEPEST, min(stride, 0.1 * range)));
    stride *= 1.06;
  }
  return sight;
}

/** 从地面点射向光源的光线 */
struct Beam {
  /** 以机位处的水平面为准的坐标，越远处的地面越低；米 */
  vec3 origin;
  vec3 direction;
  /** 起点在地图上的位置，以及每前进一米的变化 */
  vec2 start;
  vec2 rate;
  /** 前进每米须看多远处的级别：光束越走越宽，不必看得太细 */
  float widening;
};

/** 光线前进 t 米处：离地面的高度所张的角度，以及自身的海拔（相对眼睛） */
vec2 beamAt(Beam beam, float t) {
  vec3 point = beam.origin + beam.direction * t;
  float along = dot(point.xy, point.xy);
  float level = point.z + along * CURVE;
  float ground = coarseHeight(beam.start + beam.rate * t, max(sqrt(along), beam.widening * t));
  return vec2((level - ground) / t, level);
}

Beam beamFrom(vec2 offset, float height, vec3 direction, float widening) {
  // 沿光线逐点换算太慢，取割线近似：60 km 外的误差仍不到所用高程的一格
  vec2 start = mercatorOffset(offset);
  vec2 rate = (mercatorOffset(offset + direction.xy * SECANT_M) - start) / SECANT_M;
  return Beam(vec3(offset, height - dot(offset, offset) * CURVE), direction, start, rate, widening);
}

/** 从地面点望向光源，光源圆面露出的比例；radius 为圆面的角半径 */
float sunlit(vec2 offset, float height, vec3 toLight, float radius) {
  // 投下影子的山越远，半影越宽，用较粗的一级即可
  Beam beam = beamFrom(offset, height, toLight, 4.0);
  float first = 1.5 * spacingAt(length(offset));
  float clear = 1.0;
  float closest = first;
  float t = first;
  for (int i = 0; i < SHADOW_STEPS; i++) {
    vec2 here = beamAt(beam, t);
    if (here.y > highest) break;
    if (here.x < clear) {
      clear = here.x;
      closest = t;
    }
    if (clear + SHADOW_BIAS < -radius) return 0.0;
    t *= SHADOW_STRIDE;
  }
  if (clear < SHADOW_DOUBT) {
    // 大步可能跨过尖锐的山脊，在最接近处的前后逐次减半地细查
    float stride = SHADOW_STRIDE;
    for (int i = 0; i < 3; i++) {
      stride = sqrt(stride);
      float middle = closest;
      for (int side = 0; side < 2; side++) {
        t = max(first, side == 0 ? middle / stride : middle * stride);
        float gap = beamAt(beam, t).x;
        if (gap < clear) {
          clear = gap;
          closest = t;
        }
      }
    }
  }
  return smoothstep(-radius, radius, clear + SHADOW_BIAS);
}
