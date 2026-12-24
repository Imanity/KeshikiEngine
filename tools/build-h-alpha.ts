/**
 * 生成 public/data/h-alpha.jpg：全天 Hα 强度，单位瑞利，不含恒星。
 * - 赤纬 −11° 以北：NSNS DR0.2（Ziegenbalg，doi:10.3847/2515-5172/ad9478），约 10″；
 * - 其余：Finkbeiner 2003 的合成图（ApJS 146, 407），约 6′。
 * 两者都已扣除星光，并以 WHAM 为基准标定。瓦片共约 180 MB，缓存在 .cache/。
 */
import { GALACTIC } from '../src/core/astro/galactic.ts';
import { rotate } from '../src/core/math/mat3.ts';
import { fromLonLat, RAD, type Vec3 } from '../src/core/math/vec3.ts';
import { encodeLuminance, H_ALPHA_MAP } from '../src/core/photometry/luminance-map.ts';
import { decodeFits } from './fits.ts';
import { allTiles, downloadTiles, locate } from './hips-tiles.ts';
import { saveSkyMap, skyMapDirection } from './sky-map.ts';

/** 每像素 2.6′，与 NSNS 2 级瓦片的 1.7′ 相当 */
const WIDTH = 8192;
/** 两套数据在此赤纬范围内过渡；NSNS 止于 −16° */
const SEAM = [-15 * RAD, -11 * RAD];

async function loadSurvey(source: string, cache: string, order: number, tileSize: number) {
  const tiles = await downloadTiles(
    { source, cache, extension: 'fits' },
    order,
    allTiles(order),
    decodeFits,
  );
  /** 没有数据处为 NaN */
  return (direction: Vec3) => {
    const { tile, ne, nw } = locate(direction, order, tileSize);
    // FITS 图像的行自下而上，与 HiPS 的 JPEG、PNG 瓦片相反
    return tiles.get(tile)?.[(tileSize - 1 - ne) * tileSize + nw] ?? Number.NaN;
  };
}

const CDS = 'https://alasky.cds.unistra.fr';
const [north, south] = await Promise.all([
  loadSurvey(`${CDS}/simg.de/simg.de_P_NSNS_DR0_2_halpha`, 'nsns', 2, 512),
  loadSurvey(`${CDS}/FinkbeinerHalpha`, 'finkbeiner', 3, 128),
]);

/** 取样点相对像素中心的偏移，像素；四点平均以免锯齿 */
const OFFSETS = [-0.25, 0.25].flatMap((x) => [-0.25, 0.25].map((y) => [x, y]));
const seamRatios: number[] = [];

function intensityAt(ra: number, dec: number) {
  const direction = fromLonLat(ra, dec);
  const detailed = north(direction);
  const weight = Number.isNaN(detailed) ? 0 : Math.min(1, (dec - SEAM[0]) / (SEAM[1] - SEAM[0]));
  if (weight === 1) return detailed;
  const coarse = south(rotate(GALACTIC, direction));
  if (weight > 0 && coarse > 20) seamRatios.push(detailed / coarse);
  return weight > 0 ? weight * detailed + (1 - weight) * coarse : coarse;
}

await saveSkyMap('h-alpha.jpg', WIDTH, (x, y) => {
  const samples = OFFSETS.map(([dx, dy]) => {
    const { ra, dec } = skyMapDirection(x + dx, y + dy, WIDTH);
    return Math.max(0, intensityAt(ra, dec));
  });
  const value = encodeLuminance(samples.reduce((a, b) => a + b) / samples.length, H_ALPHA_MAP);
  return [value, value, value];
});

seamRatios.sort((a, b) => a - b);
const quantiles = [0.16, 0.5, 0.84].map((q) =>
  seamRatios[Math.floor(q * (seamRatios.length - 1))].toFixed(2),
);
console.log(`衔接带内 NSNS 与 Finkbeiner 之比：${quantiles.join('，')}`);
