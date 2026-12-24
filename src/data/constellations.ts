import { type ConstellationRow, toFigure } from '../core/astro/constellations.ts';
import { loadJson } from './assets.ts';

/** 星座连线，由 tools/build-constellations.ts 生成。 */
export const loadConstellations = async () =>
  (await loadJson<ConstellationRow[]>('constellations.json')).map(toFigure);
