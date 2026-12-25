import type { Vec3 } from '../math/vec3.ts';
import { earthCurve, type Outlook } from '../terrain/skyline.ts';
import { CLOUD, cloudTransmission } from './clouds.ts';
import { LAMP_COLOR } from './light-pollution.ts';

/** 从上方看到的低云，供测光；逐点的画法见 shaders/air.glsl */

/** 视线到达脚下 dropM 处的云顶时，走过的地面距离，米；看不到时为无穷远 */
export function cloudSeaDistance(
  dropM: number,
  altitude: number,
  outlook: Pick<Outlook, 'refraction'>,
) {
  const slope = Math.tan(altitude);
  const inside = slope * slope - 4 * earthCurve(outlook) * dropM;
  return slope < 0 && inside > 0
    ? (2 * dropM) / (Math.sqrt(inside) - slope)
    : Number.POSITIVE_INFINITY;
}

/**
 * 云顶的平均亮度，cd/m²。beams 为穿过更高的云之后到达云顶的日月照度，skylight 为漫射光，lx；
 * lamps 为灯光照亮云底的亮度。
 */
export function cloudTopLuminance(
  depth: number,
  skylight: Vec3,
  beams: { direction: Vec3; illuminance: Vec3 }[],
  lamps: number,
): Vec3 {
  const reflectance = (cosine: number) => 1 - cloudTransmission(depth, cosine);
  const diffuse = reflectance(CLOUD.DIFFUSE_COSINE);
  return skylight.map((lux, c) => {
    const direct = beams.reduce((sum, { direction, illuminance }) => {
      const height = Math.max(0, direction[2]);
      return sum + illuminance[c] * height * reflectance(Math.max(CLOUD.LOWEST_COSINE, height));
    }, 0);
    return (direct + lux * diffuse) / Math.PI + (LAMP_COLOR[c] * lamps * (1 - diffuse)) / diffuse;
  }) as Vec3;
}
