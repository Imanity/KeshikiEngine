import { type Landmark, landmarksAround } from '../core/buildings/landmark.ts';
import { type LandmarkShape, parseLandmark } from '../core/buildings/landmark-file.ts';
import { type Outcrop, outcropOf } from '../core/buildings/outcrops.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import { loadAsset } from './assets.ts';

/** 随库发布的精细模型，每座一个文件 */
const FOLDER = 'landmarks/';
/** 走到这么远以外会重新载入地形，见 state/scene.ts，米 */
const WALKED_M = 300;

export interface LoadedLandmark {
  landmark: Landmark;
  shape: LandmarkShape;
}

async function loadShape(id: string, root: string) {
  const packed = await loadAsset(`${FOLDER}${id}.bin`, undefined, root);
  const unpacked = packed.stream().pipeThrough(new DecompressionStream('gzip'));
  return parseLandmark(await new Response(unpacked).arrayBuffer());
}

async function loadShapes(landmarks: Landmark[], root: string): Promise<LoadedLandmark[]> {
  const loaded = await Promise.all(
    landmarks.map(async (landmark) => {
      try {
        return { landmark, shape: await loadShape(landmark.id, root) };
      } catch (error) {
        console.warn(`${landmark.name}的精细模型未能载入`, error);
        return null;
      }
    }),
  );
  return loaded.filter((each) => each !== null);
}

/** 四周的精细模型；载不到的不画，由地图上的同一座代替。root 见 assets.ts */
export const loadLandmarks = (point: Point, root: string) =>
  loadShapes(
    landmarksAround(point).map(({ landmark }) => landmark),
    root,
  );

/** 不重新载入地形时走得到的礁石与山头；载不到的当作没有，仍站在地形上 */
export async function loadOutcrops(point: Point, root: string): Promise<Outcrop[]> {
  const near = landmarksAround(point).filter(({ landmark: { ground }, distanceM }) => {
    const reachM = Math.max(...(ground?.outline ?? []).map((corner) => Math.hypot(...corner)));
    return (ground?.sea || ground?.hill) && distanceM - reachM < WALKED_M;
  });
  const loaded = await loadShapes(
    near.map(({ landmark }) => landmark),
    root,
  );
  return loaded.map(({ landmark, shape }) => outcropOf(shape, landmark));
}

/** 随库发布的文件是否为别处的地标 */
export function isLandmarkElsewhere(path: string, point: Point) {
  const id = path.split(`data/${FOLDER}`)[1]?.replace('.bin', '');
  return id !== undefined && !landmarksAround(point).some(({ landmark }) => landmark.id === id);
}
