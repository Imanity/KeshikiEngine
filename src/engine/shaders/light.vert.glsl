// 路灯、桥灯与障碍灯：按光强画成点光源，与星点一样总能量守恒。依赖 terrain 与 placed
/** 东、北、上，米；光强，cd；颜色由暖到冷 */
in vec3 origin;
in vec2 power;

/** 坐标的原点相对眼睛的位移，米 */
uniform vec3 shift;
/** 高度从脚下的地面算起 */
uniform bool grounded;
/** 光朝下照的路灯；其余的灯各个方向一样亮 */
uniform bool shaded;
/** 亮着的程度，0–1 */
uniform float lit;
uniform vec3 warm;
uniform vec3 cool;

uniform float mirrorRise;
uniform float exposure;
uniform float pixelAngle;
uniform float spread;
uniform vec2 viewport;
uniform vec3 haze;
/** 低云的底与顶，相对眼睛，米；衰减系数，1/m；云量 */
uniform vec4 lowCloud;

/** 离光斑中心的距离，与发光面的半径，以 spread 为单位 */
out vec2 offset;
flat out float disc;
out vec3 peak;
flat out float range;

const float VISIBLE = 0.002;
/** 光晕最大的半径，像素 */
const float MAX_RADIUS = 400.0;
/** 灯具发光面的半径，米：近看时不再是一点 */
const float SOURCE_M = 0.12;
/** 接近水平的方向上只剩这么多光：截光型灯具在 90° 处不超过 10 cd/klm，约为正下方的几分之一 */
const float SIDEWAYS = 0.06;
/** 光强由此截断，以偏离正下方的角度的余弦计，与 street-lamps.ts 的 THROW 相当 */
const vec2 CUTOFF = vec2(0.24, 0.45);

/** 眼睛与灯之间的低云留下的光 */
float pastCloud(vec3 at) {
  if (lowCloud.w <= 0.0) return 1.0;
  float low = min(0.0, at.z);
  float high = max(0.0, at.z);
  float inside = max(0.0, min(high, lowCloud.y) - max(low, lowCloud.x)) / max(1.0, high - low);
  return 1.0 - lowCloud.w * (1.0 - exp(-lowCloud.z * inside * length(at)));
}

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec3 at = origin + shift;
  range = length(at.xy);
  if (grounded) at.z = origin.z + heightAt(at.xy, range) - CURVE * range * range;
  // 画倒影时，眼睛在水面以下的对称处
  vec3 seen = vec3(at.xy, at.z + mirrorRise);
  float away = length(seen);
  if (lit <= 0.0 || -(viewMatrix * vec4(seen / away, 0.0)).z < FARTHEST_COSINE) return;

  float candela = power.x * lit;
  if (shaded) {
    float down = seen.z / away;
    candela *= SIDEWAYS + smoothstep(CUTOFF.x, CUTOFF.y, down) / max(CUTOFF.x, down);
  }
  disc = SOURCE_M / (away * pixelAngle * spread);
  vec3 received = candela / (away * away) * mix(warm, cool, power.y) * exp(-haze * range) * pastCloud(at);
  // 发光面以内一样亮，边缘以外是 Moffat 轮廓的光晕，见 stars.vert.glsl；除以两者的积分，总能量守恒
  float area = PI * spread * spread * (disc * disc + 4.0 / 3.0 * disc + 2.0 / 3.0);
  peak = received * exposure / (pixelAngle * pixelAngle * area);
  float brightest = max(peak.r, max(peak.g, peak.b));
  if (brightest < VISIBLE) return;

  // 光晕是镜头里的，不该被灯前的路面切掉一块；俯视时路面离得更近，因此多往前移一些，但不能透过楼看见
  float nearer = 0.6 / away + 2.0 * (1.0 + disc) * spread * pixelAngle / max(0.02, -seen.z / away);
  vec4 center = placed(seen * (1.0 - min(0.05, nearer)));
  float radius = min(MAX_RADIUS, (disc + sqrt(pow(brightest / VISIBLE, 0.4) - 1.0)) * spread);
  offset = position.xy * radius / spread;
  gl_Position = center + vec4(position.xy * radius * 2.0 / viewport * center.w, 0.0, 0.0);
}
