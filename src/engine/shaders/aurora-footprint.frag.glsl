// 极光的足迹：每条磁力线上各有多少光，按它在 110 km 高处的位置展开。弧与褶皱的形状是示意
in vec2 screen;
out vec4 color;

/** 这张图的边长 */
uniform float size;
/** 地平坐标系 → 偶极坐标系，x 轴指向磁午夜 */
uniform mat3 magneticAxes;
uniform vec3 magneticCenter;
uniform float hemisphere;
/** 各整点磁地方时的极光带边界，地磁纬度，弧度 */
uniform float boundaries[BOUNDARY_COUNT];
/** 最亮处的平均强度：绿线与红线，kR */
uniform vec2 intensity;
/** 褶皱的起伏与尺度之比，随地磁活动增大 */
uniform float folding;
/** 形状随之变化的时间，秒 */
uniform float seconds;
/** 曝光时间，秒：其间移动得快的细节被抹平 */
uniform float shutterS;

/** 褶皱的尺度，由大到小，km */
const int FOLDS = 4;
const float FOLD_KM[FOLDS] = float[](420.0, 130.0, 42.0, 14.0);
/** 沿弧排列的光柱的疏密，km */
const int RAYS = 3;
const float RAY_KM[RAYS] = float[](9.0, 3.6, 1.4);
/** 形状变化的快慢，km/s：移过自身尺度那么远时，已面目全非 */
uniform float speed;
/** 弧与弧的间隔，km */
const float SPACING_KM = 130.0;
/** 光幕的厚度，与它两侧较弥散的光，km（标准差） */
const float SHEET_KM = 1.2;
const float HALO_KM = 9.0;
const float RED_KM = 30.0;
/** 弧占总光量的比例，其余是成片的弥散极光 */
const float ARC_SHARE = 0.4;
/** 弥散极光浓淡的尺度，km */
const float PATCH_KM = 260.0;
/** 弧时断时续，使平均强度仍为 1 */
const float ARC_GAIN = 4.3;

/** 每个格点两个随机的方向，各分量在 −1..1。Hoskins 的 hash33；整数乘法在核显上慢得多 */
mat2x3 corner(ivec3 cell) {
  // 数值过大时单精度不够用，每隔 1024 格重复
  vec3 p = fract(vec3(cell & 1023) * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  vec3 random = fract((p.xxy + p.yxx) * p.zyx);
  return mat2x3(random, fract(random.zxy * 127.1 + random * 311.7)) * 2.0 - mat2x3(vec3(1.0), vec3(1.0));
}

/** 梯度噪声：两个互不相关、平滑变化的值，平均为 0，多在 −1..1 之间 */
vec2 noise(vec3 p) {
  ivec3 cell = ivec3(floor(p));
  vec3 f = p - floor(p);
  vec3 ease = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 sum = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    ivec3 at = ivec3(i & 1, i >> 1 & 1, i >> 2);
    vec3 weight = mix(1.0 - ease, ease, vec3(at));
    sum += weight.x * weight.y * weight.z * ((f - vec3(at)) * corner(cell + at));
  }
  return 1.6 * sum;
}

float square(float x) {
  return x * x;
}

/** 曝光期间仍看得清的程度 */
float kept(float scaleKm) {
  return 1.0 / (1.0 + square(2.0 * shutterS * speed / scaleKm));
}

float boundaryAt(float hourAngle) {
  float hour = mod(hourAngle / (2.0 * PI), 1.0) * float(BOUNDARY_COUNT);
  int i = int(hour) % BOUNDARY_COUNT;
  float t = smoothstep(0.0, 1.0, fract(hour));
  return mix(boundaries[i], boundaries[(i + 1) % BOUNDARY_COUNT], t);
}

/** 绿线与红线的平均强度占最亮处的比例，与 core/aurora/emission.ts 一致；beyond 为边界以内多少度 */
vec2 meanShare(float beyond, float hourAngle) {
  float away = (beyond - PROFILE_PEAK) / (beyond < PROFILE_PEAK ? PROFILE_EQUATORWARD : PROFILE_POLEWARD);
  return exp(-0.5 * away * away) * mix(NOON, vec2(1.0), square((1.0 + cos(hourAngle)) / 2.0));
}

/** 横截面为高斯分布的一条弧；乘以间隔后，平均值为 1 */
float across(float distanceKm, float widthKm) {
  return SPACING_KM / (2.5066 * widthKm) * exp(-0.5 * square(distanceKm / widthKm));
}

void main() {
  // 近处细、远处粗，见 FOOTPRINT
  vec2 foot = FOOTPRINT_KM * sinh((screen * 2.0 - 1.0) * FOOTPRINT_SPAN);
  float distanceKm = max(1e-3, length(foot));
  float texelKm = 2.0 * FOOTPRINT_SPAN / size * length(vec2(FOOTPRINT_KM, distanceKm));
  float arc = min(distanceKm / EARTH_KM, 0.5 * PI);
  vec3 up = vec3(foot / distanceKm * sin(arc), cos(arc));
  vec3 from = magneticAxes * up - magneticCenter;
  from.z *= hemisphere;
  float colatitude = atan(length(from.xy), from.z);
  float hourAngle = atan(from.y, from.x);

  vec2 share = meanShare(degrees(0.5 * PI - colatitude - boundaryAt(hourAngle)), hourAngle);
  if (max(share.x, share.y) < 1e-4) {
    color = vec4(0.0);
    return;
  }

  // 以磁极为原点的平面，逐级推移，使弧弯曲、折叠
  vec2 place = colatitude * EARTH_KM * vec2(cos(hourAngle), sin(hourAngle));
  float smeared = 0.0;
  for (int i = 0; i < FOLDS; i++) {
    float scale = FOLD_KM[i];
    // 远处的一格比褶皱还大，画不出来
    if (scale < 2.0 * texelKm) break;
    float reach = folding * scale;
    float clear = kept(scale);
    place += reach * clear * noise(vec3(place / scale + 31.7 * float(i), seconds * speed / scale));
    smeared += 0.2 * square(reach * (1.0 - clear));
  }

  float warpedAngle = atan(place.y, place.x);
  float along = length(place) * warpedAngle;
  float inward = (0.5 * PI - boundaryAt(warpedAngle)) * EARTH_KM - length(place);
  float row = floor(inward / SPACING_KM);
  float sheet = sqrt(square(SHEET_KM) + smeared + square(texelKm));
  float halo = length(vec2(HALO_KM, sheet));
  float redWidth = length(vec2(RED_KM, sheet));
  vec2 arcs = vec2(0.0);
  for (float i = -1.0; i <= 1.0; i++) {
    float id = row + i;
    vec3 random = corner(ivec3(id, 5, 7))[0];
    float away = inward - (id + 0.5 + 0.35 * random.x) * SPACING_KM;
    if (abs(away) > 3.5 * redWidth) continue;
    vec2 presence = noise(vec3(along / 700.0, id * 7.31, seconds / 700.0));
    float strength = ARC_GAIN * smoothstep(-0.05, 0.5, presence.x);
    float rays = 1.0;
    for (int j = 0; j < RAYS && abs(away) < 3.5 * sheet; j++) {
      float scale = RAY_KM[j];
      float seen = kept(scale) * smoothstep(0.7, 0.2, texelKm / scale);
      if (seen < 0.02) break;
      rays *= 1.0 + 0.9 * seen * noise(vec3(along / scale, id * 3.7, seconds * speed / scale)).x;
    }
    arcs.x += strength * (0.6 * rays * across(away, sheet) + 0.4 * across(away, halo));
    arcs.y += strength * across(away, redWidth);
  }
  float patches = 1.0 + 0.8 * clamp(noise(vec3(place / PATCH_KM, seconds / 700.0)).x, -1.0, 1.0);
  color = vec4(intensity * share * mix(vec2(patches), arcs, ARC_SHARE), 0.0, 0.0);
}
