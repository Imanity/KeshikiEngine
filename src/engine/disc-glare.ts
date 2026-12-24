import { combine, cross, normalize, type Vec3 } from '../core/math/vec3.ts';
import { project, toViewSpace } from '../core/optics/projection.ts';
import type { SkyBody } from '../core/photometry/sky-state.ts';
import type { FrameState } from './frame.ts';

/**
 * 日月圆面在画面中只画到这个亮度（已乘曝光），早已是纯白；超出的光由 discGlare 直接算出光晕。
 * 若全部画进画面再逐级模糊，圆面一移出画面，整幅光晕就会在一帧内消失。
 */
export const DISC_LIMIT = 1000;

export interface DiscGlare {
  /** 光源中心，像素，左下角为原点；可以在画面以外 */
  center: [x: number, y: number];
  /** 发光面的方差，像素² */
  spread: number;
  /** 亮度 × 像素数，已乘曝光 */
  flux: Vec3;
}

const NONE: DiscGlare = { center: [0, 0], spread: 1, flux: [0, 0, 0] };

/** 日月发光的部分：重心的方向，与占圆面的比例 */
function litPart(id: 'Sun' | 'Moon', { Sun: sun, Moon: moon }: FrameState['bodies']) {
  const { apparent, remnant } = id === 'Sun' ? sun : moon;
  if (remnant)
    return {
      center: normalize(combine([1, apparent], [1, remnant.shift])),
      share: remnant.area,
    };
  if (id === 'Sun') return { center: apparent, share: 1 };
  return {
    center: litCenter(moon, sun.apparent),
    share: (1 + Math.cos(moon.phaseAngle)) / 2,
  };
}

/** 月亮发光面的重心，因月相而偏向太阳一侧；偏移由半圆与半椭圆的一阶矩之差除以面积求得 */
function litCenter({ apparent, angularRadius, phaseAngle }: SkyBody, sun: Vec3) {
  const offset = (angularRadius * (1 - Math.cos(phaseAngle)) * 4) / (3 * Math.PI);
  const towardSun = normalize(cross(cross(apparent, sun), apparent));
  return normalize(combine([1, apparent], [offset, towardSun]));
}

/** 太阳或月亮过曝的部分在镜头与眼中形成的光晕，在画面内外连续。width、height 为屏幕像素。 */
export function discGlare(
  frame: Pick<FrameState, 'bodies' | 'view' | 'exposure' | 'lighting' | 'unobstructed' | 'layers'>,
  id: 'Sun' | 'Moon',
  width: number,
  height: number,
): DiscGlare {
  const { view, exposure, lighting, layers } = frame;
  const isSun = id === 'Sun';
  if (!layers[isSun ? 'sun' : 'moon']) return NONE;
  const { k, halfExtent } = view;
  const { center, share } = litPart(id, frame.bodies);
  if (share === 0) return NONE;
  const seen = toViewSpace(center, view);
  const plane = project(seen, k);
  if (!plane) return NONE;
  const pixelsPerUnit = width / (2 * halfExtent[0]);
  // 投影把单位立体角放大到的面积：径向与切向放大率之积
  const scale = ((1 + k * seen[2]) / (k + seen[2]) ** 3) * pixelsPerUnit ** 2;
  const area = Math.PI * frame.bodies[id].angularRadius ** 2 * share * scale;
  const visible = layers.ground ? frame.unobstructed[isSun ? 0 : 1] : 1;
  const illuminance = isSun ? lighting.sunlight : lighting.moonlight;
  return {
    center: [width / 2 + plane[0] * pixelsPerUnit, height / 2 + plane[1] * pixelsPerUnit],
    spread: area / (4 * Math.PI),
    flux: illuminance.map(
      (lux) => visible * Math.max(0, lux * exposure * scale - DISC_LIMIT * area),
    ) as Vec3,
  };
}
