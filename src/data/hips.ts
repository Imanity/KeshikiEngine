import { Mirrors } from './mirrors.ts';

export interface Survey {
  mirrors: Mirrors;
  minOrder: number;
  maxOrder: number;
}

export const TILE_SIZE = 512;

export const DSS2_COLOR: Survey = {
  mirrors: new Mirrors([
    'https://irsa.ipac.caltech.edu/data/hips/CDS/DSS2/color',
    'https://alasky.cds.unistra.fr/DSS/DSSColor',
  ]),
  minOrder: 0,
  maxOrder: 9,
};

export async function fetchTile(survey: Survey, order: number, pixel: number, signal: AbortSignal) {
  const folder = Math.floor(pixel / 10_000) * 10_000;
  const path = `Norder${order}/Dir${folder}/Npix${pixel}.jpg`;
  return createImageBitmap(await survey.mirrors.fetch(path, signal));
}
