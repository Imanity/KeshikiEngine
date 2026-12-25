/** 四个随机数，0–1：画面中的位置、大小、在一程中走到哪里 */
in vec4 chance;

/** 由小到大的尺寸（mm）与末速度（m/s），见 core/weather/precipitation.ts */
uniform vec2 sizes[SIZE_CLASSES];
uniform float thirdMoment;
/** 边缘有多松散，以半径计 */
uniform float fluff;
/** 光有多集中在前方：越大，看上去越接近身后的亮度 */
uniform float asymmetry;
/** 每一片偏离平均速度的程度 */
uniform float flutter;
/** 吹去的方向，东、北，m/s */
uniform vec2 wind;
/** 镜头的口径，mm */
uniform float lens;
uniform float shutterS;
/** 比这更淡的不画，见 core/weather/fall-budget.ts */
uniform float faintest;
/** 播放动画的时间，秒；画面静止时为 0 */
uniform float seconds;
/** 视线转过多少，以所画范围的宽高计 */
uniform vec2 turned;
/** 照到水平面上的漫射光，lx；日月从某一方向照来，摊到四面八方的亮度，cd/m² */
uniform vec3 skylight;
uniform vec3 beams;
uniform vec3 streetLight;
uniform sampler2D builtUp;
uniform vec2 builtUpCenter;
uniform float eyeHeightM;
uniform float exposure;
uniform float pixelAngle;
uniform vec2 viewport;

/** 离痕迹中点的距离，像素；x 沿运动的方向 */
out vec2 local;
/** 中轴的半长、半宽、边缘渐淡的一半，像素 */
flat out vec3 shape;
/** 边缘参差的幅度，像素；以及决定形状的两个相位 */
flat out vec3 ragged;
flat out vec4 paint;

/** 与 building.frag.glsl 一致 */
const float LAMP_HEIGHT_M = 10.0;
/** 雪片的轮廓凹凸多少，以松散的边缘计；示意 */
const float RAGGED = 0.5;
/** 每一程的首尾渐显、渐隐的部分 */
const float EMERGING = 0.2;

vec2 sizeAt(float share) {
  float position = clamp(share * float(SIZE_CLASSES) - 0.5, 0.0, float(SIZE_CLASSES) - 1.001);
  int i = int(position);
  return mix(sizes[i], sizes[i + 1], fract(position));
}

/** 本身的亮度，cd/m² */
vec3 luminanceAt(vec3 spot) {
  float dense = textureLod(builtUp, 0.5 + 0.5 * (spot.xy - builtUpCenter) / BUILT_UP_SPAN_M, 0.0).r;
  vec3 lamps = streetLight * dense;
  // 高过路灯便照不到，但仍看得见脚下被照亮的一整片街道
  vec3 above = skylight + lamps * exp(-max(0.0, eyeHeightM + spot.z) / LAMP_HEIGHT_M);
  vec3 below = DULL_GROUND * (skylight + lamps);
  return beams + mix(below, above, cloudShare(normalize(spot).z, asymmetry)) / PI;
}

void hide() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}

void main() {
  vec2 drop = sizeAt(chance.z);
  vec3 velocity = vec3(wind, -drop.y) + flutter * drop.y * (2.0 * fract(chance.xyw * 57.0) - 1.0);
  float speed = length(velocity);

  // 第几个就有多大：越靠前，看起来越大。各自代表的视野按投影的伸缩修正，见 Fall.thirdMoment
  vec2 reach = MARGIN * halfExtent;
  float plenty = 4.0 * reach.x * reach.y * thirdMoment / (3.0 * (float(gl_InstanceID) + 0.5));
  float centralArea = (1.0 + k) * (1.0 + k);
  // 一程约横越半个画面，走完后换个地方重新开始
  float stride = min(1.0, (1.0 + k) * max(halfExtent.x, halfExtent.y));
  float lap = stride * 1e-3 * drop.x / pow(plenty * centralArea, 1.0 / 3.0) / speed;
  float laps = seconds / lap + chance.w;
  float progress = seconds > 0.0 ? fract(laps) - 0.5 : 0.0;
  vec2 at = 2.0 * fract(chance.xy + turned + floor(laps) * vec2(0.75487767, 0.56984029)) - 1.0;

  float area = solidAnglePerArea(at * reach, k);
  if (area <= 0.0) { hide(); return; }
  float range = 1e-3 * drop.x / pow(plenty * area, 1.0 / 3.0);
  vec3 spot = viewBasis * unproject(at * reach, k) * range + velocity * lap * progress;

  // 不超出眼睛所在处，否则投影没有意义；此时本已极淡
  vec3 trail = 0.5 * shutterS * velocity;
  trail *= min(1.0, 0.9 * length(spot) / max(1e-6, length(trail)));
  vec4 from = placed(spot - trail);
  vec4 to = placed(spot + trail);
  if (min(from.w, to.w) < 0.05 * range) { hide(); return; }
  vec2 run = 0.5 * viewport * (to.xy / to.w - from.xy / from.w);
  float runLength = length(run);
  vec2 along = runLength > 1e-3 ? run / runLength : vec2(0.0, 1.0);

  float distance = length(spot);
  float pixel = 1e3 * distance * pixelAngle * sqrt(area / centralArea);
  float path = 1e3 * shutterS * length(cross(velocity, spot)) / distance;
  vec2 trace = traceOf(drop.x, path, lens, pixel);
  if (trace.y < faintest) { hide(); return; }
  float opacity = trace.y;
  if (seconds > 0.0) opacity *= smoothstep(0.0, EMERGING, 0.5 - abs(progress));

  // 清晰的圆与散开的圆相叠，边缘在两者中较小的一个的宽度内渐淡；至少淡过一个像素
  shape = vec3(runLength, vec2(trace.x, min(drop.x, blurOf(lens, pixel)) + fluff * drop.x) / pixel) * 0.5;
  shape.z = max(0.5, shape.z);
  // 渐淡使圆头的面积略大，浓淡相应减少
  float extent = shape.y * (PI * shape.y + 2.0 * runLength);
  opacity *= extent / (extent + PI / 3.0 * shape.z * shape.z);
  paint = vec4(luminanceAt(spot) * exposure, 1.0) * opacity;
  // 失焦越多，轮廓越接近圆
  ragged = vec3(RAGGED * fluff * shape.y * drop.x / trace.x, 2.0 * PI * fract(chance.xy * 91.0));
  float margin = shape.y + shape.z + ragged.x;
  local = position.xy * vec2(shape.x + margin, margin);
  vec4 end = position.x < 0.0 ? from : to;
  vec2 offset = along * position.x * margin + vec2(-along.y, along.x) * local.y;
  // 除以 w，各角便不再有远近之分，local 才按画面均匀变化；近于最近深度的也照画
  gl_Position = vec4(end.xy / end.w + 2.0 * offset / viewport, max(-1.0, end.z / end.w), 1.0);
}
