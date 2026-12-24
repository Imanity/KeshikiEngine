import { type HighRise, tilesWithin } from '../core/buildings/high-rises.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import { loadJson } from './assets.ts';

/** 随应用发布的高楼清单，按地方分块；其中没有高楼的块不存在 */
const FOLDER = 'high-rises/';

/** 四周 reachM 以内各块中的高楼。root 见 assets.ts */
export async function loadHighRises(
  { latitude, longitude }: Point,
  reachM: number,
  root: string,
): Promise<HighRise[]> {
  const known = new Set(await loadJson<string[]>(`${FOLDER}index.json`, root));
  const names = tilesWithin(latitude, longitude, reachM).filter((name) => known.has(name));
  const load = (name: string) => loadJson<HighRise[]>(`${FOLDER}${name}.json`, root);
  return (await Promise.all(names.map(load))).flat();
}

/** 随应用发布的文件中，某处用不到的：别处的高楼 */
export function isElsewhere(path: string, { latitude, longitude }: Point, reachM: number) {
  const name = path.split(`data/${FOLDER}`)[1]?.replace('.json', '');
  if (!name || name === 'index') return false;
  return !tilesWithin(latitude, longitude, reachM).includes(name);
}
