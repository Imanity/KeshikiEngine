/**
 * 测量亮星在 DSS 影像上的光晕，拟合 亮度 = K · 照度 / θ²，得到 src/core/photometry/dss.ts 的 DSS_HALO。
 * 用法：node tools/calibrate-dss-halo.ts
 */
import { combine, cross, fromLonLat, normalize, RAD } from '../src/core/math/vec3.ts';
import { DSS_ZERO_POINT, dssLuminance } from '../src/core/photometry/dss.ts';
import { luminanceOf, magnitudeToIlluminance } from '../src/core/photometry/units.ts';
import { loadTiles, TILE_SIZE } from './dss-sampler.ts';
import { locate } from './hips-tiles.ts';
import { loadHyg } from './hyg.ts';

const ORDER = 5;
const RADII = [
  0.02, 0.04, 0.06, 0.08, 0.1, 0.13, 0.16, 0.2, 0.24, 0.28, 0.32, 0.36, 0.4, 0.5, 0.6, 0.7, 0.8,
].map((degrees) => degrees * RAD);
const BACKGROUND_RADIUS = 1.2 * RAD;
/** 每圈的取样数；取中位数，不受衍射芒和邻近恒星影响 */
const SAMPLES = 72;
/** 只用既未饱和、又明显高于背景的部分，以影像零点为单位 */
const USABLE = [0.25, 3.5];
/** 周围有明亮星云，测不准 */
const NEBULOUS = ['Alcyone', 'Meissa'];

const catalog = (await loadHyg())
  .filter((row) => !NEBULOUS.includes(row('proper')))
  .sort((a, b) => Number(a('mag')) - Number(b('mag')));
// 最亮的 34 颗，再从 3.5 等以内均匀抽取一些
const stars = catalog.slice(0, 300).filter((_, i) => i < 34 || i % 11 === 0);

const rings = stars.map((row) => {
  const center = fromLonLat(Number(row('rarad')), Number(row('decrad')));
  const east = normalize(cross([0, 0, 1], center));
  const north = cross(center, east);
  return [...RADII, BACKGROUND_RADIUS].map((radius) =>
    Array.from({ length: SAMPLES }, (_, i) => {
      const angle = (i / SAMPLES) * 2 * Math.PI;
      const offsets = [Math.sin(angle) * radius, Math.cos(angle) * radius];
      return locate(
        normalize(combine([1, center], [offsets[0], east], [offsets[1], north])),
        ORDER,
      );
    }),
  );
});
const tiles = await loadTiles(
  ORDER,
  rings.flat(2).map(({ tile }) => tile),
);

const measurements = stars.flatMap((row, i) => {
  const [background, ...levels] = rings[i]
    .map((ring) => {
      const values = ring.map(({ tile, ne, nw }) => {
        const image = tiles.get(tile);
        if (!image) throw new Error(`缺少瓦片 ${ORDER}/${tile}`);
        const at = (ne * TILE_SIZE + nw) * 4;
        const [r, g, b] = [0, 1, 2].map((c) => dssLuminance(image[at + c] / 255));
        return luminanceOf([r, g, b]);
      });
      return values.sort((a, b) => a - b)[SAMPLES / 2];
    })
    .reverse();
  const illuminance = magnitudeToIlluminance(Number(row('mag')));
  return levels
    .reverse()
    .map((level, j) => ({ halo: level - background, radius: RADII[j] }))
    .filter(({ halo }) => halo > USABLE[0] * DSS_ZERO_POINT && halo < USABLE[1] * DSS_ZERO_POINT)
    .map(({ halo, radius }) => Math.log10((halo * radius ** 2) / illuminance));
});
const mean = measurements.reduce((sum, value) => sum + value, 0) / measurements.length;
const variance =
  measurements.reduce((sum, value) => sum + (value - mean) ** 2, 0) / measurements.length;
console.log(
  `${stars.length} 颗星、${measurements.length} 个测点：K = ${(10 ** mean).toExponential(2)}，离散 ${(10 ** Math.sqrt(variance)).toFixed(2)} 倍`,
);
