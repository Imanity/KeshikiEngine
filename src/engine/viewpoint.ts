import { fromHorizontal } from '../core/astro/horizontal.ts';
import { RAD, wrapAngle } from '../core/math/vec3.ts';
import {
  type CameraSetup,
  FOCAL_LENGTH_RANGE_MM,
  fieldOfView,
  imageSize,
} from '../core/optics/camera.ts';
import { fovOfExtent, frameView, planeHalfExtent } from '../core/optics/projection.ts';
import type { Host } from '../state/host.ts';
import type { SceneState, SceneStore, SkyPointing } from '../state/scene.ts';

/** 足以看清土星环与金星相位 */
const MIN_FOV = 0.1 * RAD;
const MAX_FOV = 170 * RAD;
const MAX_ALTITUDE = 89.9 * RAD;
const TRANSITION_MS = 700;

export interface Size {
  width: number;
  height: number;
}

/**
 * 画面的视角。k 为投影参数：浏览时为 1（球极），取景器中为 0（直线，与普通镜头一致）。
 * 鱼眼的投影无法覆盖像圈以外的画面，取景器中仍用球极投影，边缘比实际略为舒展。
 */
export interface Viewpoint extends SkyPointing {
  k: number;
  roll: number;
  /** 0 为浏览，1 为取景器，其间为过渡 */
  finder: number;
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** 取景器中窗口长边的一半，单位与照片的宽高 across、up 相同 */
function windowReach(
  [across, up]: readonly [number, number],
  { width, height }: Size,
  finderFill: number,
) {
  const scale = finderFill * Math.min(width / across, height / up);
  return Math.max(width, height) / 2 / scale;
}

function finderFov(camera: CameraSetup, size: Size, finderFill: number) {
  if (!camera.fisheye)
    return fovOfExtent(windowReach(imageSize(camera), size, finderFill) / camera.focalLengthMm, 0);
  const [across, up] = fieldOfView(camera).map((fov) => 2 * planeHalfExtent(fov, 1));
  return fovOfExtent(windowReach([across, up], size, finderFill), 1);
}

/** 浏览时为视线与视场，取景器中为相机所见 */
export function viewpointOf(state: SceneState, host: Host, size: Size): Viewpoint {
  if (!state.viewfinder) return { ...state.pointing, k: 1, roll: 0, finder: 0 };
  const { camera, aims, selected } = host.shots();
  const fov = finderFov(camera, size, state.finderFill);
  return { ...aims[selected], fov, k: camera.fisheye ? 1 : 0, finder: 1 };
}

export const viewFrom = (
  { azimuth, altitude, fov, k, roll }: Omit<Viewpoint, 'finder'>,
  size: Size,
) =>
  frameView({ forward: fromHorizontal(azimuth, altitude), fov, k, roll }, size.width, size.height);

export function fovLimits({ viewfinder, finderFill }: SceneState, host: Host, size: Size) {
  if (!viewfinder) return [MIN_FOV, MAX_FOV] as const;
  const { camera } = host.shots();
  // 鱼眼多为定焦，焦距在面板中选择
  const fixed = finderFov(camera, size, finderFill);
  if (camera.fisheye) return [fixed, fixed] as const;
  const [shortest, longest] = FOCAL_LENGTH_RANGE_MM;
  const at = (focalLengthMm: number) => finderFov({ ...camera, focalLengthMm }, size, finderFill);
  return [at(longest), at(shortest)] as const;
}

/** 平移与缩放：浏览时移动视线；取景器中转动相机、改变焦距。 */
export function steer(scene: SceneStore, host: Host, change: Partial<SkyPointing>, size: Size) {
  const { viewfinder, finderFill, pointing } = scene.getState();
  if (viewfinder) {
    const { fov, ...aim } = change;
    const { camera, movable } = host.shots();
    if (fov !== undefined && !camera.fisheye) {
      const reachMm = windowReach(imageSize(camera), size, finderFill);
      host.changeCamera({ focalLengthMm: reachMm / planeHalfExtent(fov, 0) });
    }
    if (movable && Object.keys(aim).length > 0) host.changeAim(aim);
    return;
  }
  const { azimuth, altitude, fov } = { ...pointing, ...change };
  scene.setState({
    pointing: {
      azimuth: (azimuth + 2 * Math.PI) % (2 * Math.PI),
      altitude: clamp(altitude, -MAX_ALTITUDE, MAX_ALTITUDE),
      fov: clamp(fov, MIN_FOV, MAX_FOV),
    },
  });
}

const blend = (from: Viewpoint, to: Viewpoint, s: number): Viewpoint => ({
  azimuth: from.azimuth + wrapAngle(to.azimuth - from.azimuth) * s,
  altitude: from.altitude + (to.altitude - from.altitude) * s,
  fov: from.fov * (to.fov / from.fov) ** s,
  k: from.k + (to.k - from.k) * s,
  roll: from.roll + wrapAngle(to.roll - from.roll) * s,
  finder: from.finder + (to.finder - from.finder) * s,
});

/** 进出取景器、切换到另一张时，从当前画面平滑过渡，投影也随之连续变化。途中可再次切换。 */
export function createTransition(host: Host) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let scene = '';
  let start = Number.NEGATIVE_INFINITY;
  let from: Viewpoint | null = null;
  let shown: Viewpoint | null = null;
  return (state: SceneState, size: Size, now: number) => {
    const target = viewpointOf(state, host, size);
    const shots = state.viewfinder ? host.shots() : null;
    const next = shots ? `${shots.group} ${shots.selected}` : 'browse';
    if (next !== scene) {
      scene = next;
      from = shown;
      start = now;
    }
    const progress = reducedMotion.matches ? 1 : Math.min(1, (now - start) / TRANSITION_MS);
    const moving = from !== null && progress < 1;
    shown = from && moving ? blend(from, target, easeInOut(progress)) : target;
    return { viewpoint: shown, moving };
  };
}
