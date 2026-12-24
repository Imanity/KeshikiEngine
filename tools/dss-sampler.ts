import jpeg from 'jpeg-js';
import { downloadTiles } from './hips-tiles.ts';

export const TILE_SIZE = 512;
const DSS = {
  source: 'https://irsa.ipac.caltech.edu/data/hips/CDS/DSS2/color',
  cache: 'dss',
  extension: 'jpg',
};

export const loadTiles = (order: number, tiles: Iterable<number>) =>
  downloadTiles(DSS, order, tiles, (data) => jpeg.decode(data, { useTArray: true }).data);
