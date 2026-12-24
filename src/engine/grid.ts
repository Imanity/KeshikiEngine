import { RAD } from '../core/math/vec3.ts';
import type { GridId } from '../state/scene.ts';

const SPACINGS = [30, 15, 10, 5, 2, 1, 0.5, 0.25, 0.1].map((degrees) => degrees * RAD);

/** 网格间距，弧度 */
export const gridSpacing = (fov: number) =>
  SPACINGS.find((spacing) => spacing < fov / 4) ?? SPACINGS[SPACINGS.length - 1];

export const GRID_IDS: GridId[] = ['horizontalGrid', 'equatorialGrid', 'eclipticGrid'];

/** 0–255 的 RGB */
export const GRID_TINTS: Record<GridId, [r: number, g: number, b: number]> = {
  horizontalGrid: [143, 214, 180],
  equatorialGrid: [115, 173, 255],
  eclipticGrid: [255, 205, 120],
};
