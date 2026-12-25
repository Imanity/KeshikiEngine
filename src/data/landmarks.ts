import { type Landmark, landmarksAround } from '../core/buildings/landmark.ts';
import { type LandmarkShape, parseLandmark } from '../core/buildings/landmark-file.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import { loadAsset } from './assets.ts';

/** 随库发布的精细模型，每座一个文件 */
const FOLDER = 'landmarks/';

export interface LoadedLandmark {
  landmark: Landmark;
  shape: LandmarkShape;
}

async function loadShape(id: string, root: string) {
  const packed = await loadAsset(`${FOLDER}${id}.bin`, undefined, root);
  const unpacked = packed.stream().pipeThrough(new DecompressionStream('gzip'));
  return parseLandmark(await new Response(unpacked).arrayBuffer());
}

/** 四周的精细模型；载不到的不画，由地图上的同一座代替。root 见 assets.ts */
export async function loadLandmarks(point: Point, root: string): Promise<LoadedLandmark[]> {
  const loaded = await Promise.all(
    landmarksAround(point).map(async ({ landmark }) => {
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

/** 随库发布的文件是否为别处的地标 */
export function isLandmarkElsewhere(path: string, point: Point) {
  const id = path.split(`data/${FOLDER}`)[1]?.replace('.bin', '');
  return id !== undefined && !landmarksAround(point).some(({ landmark }) => landmark.id === id);
}
