import { gunzipSync } from 'node:zlib';
import { fetchCached } from './fetch-cached.ts';
import { parseTable } from './table.ts';

const REPOSITORY = 'https://codeberg.org/astronexus';
const HYG = 'hyg/media/branch/main/data/hyg/CURRENT/hyg_v44.csv.gz';
const AT_HYG = 'athyg/media/branch/main/data/subsets/athyg_40_reduced_m11.csv.gz';

async function load(path: string) {
  const archive = await fetchCached(`${REPOSITORY}/${path}`, path.split('/').at(-1) ?? path);
  if (!archive) throw new Error(`${path} 不存在`);
  return parseTable(gunzipSync(archive).toString('utf8')).filter((row) => row('proper') !== 'Sol');
}

/** HYG：依巴谷等星表的汇编，亮于约 7.5 等时完备 */
export const loadHyg = () => load(HYG);
/** AT-HYG 中亮于 11 等的恒星，以第谷 2 星表为主；70 MB */
export const loadAtHyg = () => load(AT_HYG);
