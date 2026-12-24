import { MathUtils, PerspectiveCamera } from 'three';
import { RAD } from '../core/math/vec3.ts';
import type { ViewFrame } from '../core/optics/projection.ts';

/** 画面能看到的离视线最远的角度：最大视场 170° 的方形画面，四角约 105° */
export const FARTHEST_ANGLE = 115 * RAD;

export const createSkyCamera = () => new PerspectiveCamera(60, 1, 1e-3, 3);

/** 把相机放到球心后方 k 处，普通透视矩阵即得到所需投影，见 core/optics/projection.ts。 */
export function applyView(camera: PerspectiveCamera, { forward, up, k, halfExtent }: ViewFrame) {
  // k = 1 时相机就在球面上，必须裁掉视线背后紧贴相机的网格，否则它会挡住整个画面
  camera.near = Math.max(1e-3, k + Math.cos(FARTHEST_ANGLE));
  camera.fov = MathUtils.radToDeg(2 * Math.atan(halfExtent[1]));
  camera.aspect = halfExtent[0] / halfExtent[1];
  camera.position.set(-k * forward[0], -k * forward[1], -k * forward[2]);
  camera.up.set(...up);
  camera.lookAt(...forward);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
