/** 由 HYG 星表生成 public/data/stars.bin，记录格式见 src/data/stars.ts。 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadHyg } from './hyg.ts';

const LIMITING_MAGNITUDE = 9;
/** 自行归算到的历元；几十年内的误差远小于 1″。 */
const EPOCH = 2027;
const RECORD_BYTES = 12;

const stars = (await loadHyg())
  .filter((row) => Number(row('mag')) <= LIMITING_MAGNITUDE)
  .map((row) => {
    const dec = Number(row('decrad'));
    const years = EPOCH - 2000;
    return {
      ra: Number(row('rarad')) + (Number(row('pmrarad')) * years) / Math.cos(dec),
      dec: dec + Number(row('pmdecrad')) * years,
      mag: Number(row('mag')),
      bv: Number(row('ci')), // 缺失时为 0，按白色处理
    };
  })
  .sort((a, b) => a.mag - b.mag);

const buffer = Buffer.alloc(stars.length * RECORD_BYTES);
stars.forEach(({ ra, dec, mag, bv }, i) => {
  const at = i * RECORD_BYTES;
  buffer.writeFloatLE(ra, at);
  buffer.writeFloatLE(dec, at + 4);
  buffer.writeInt16LE(Math.round(mag * 1000), at + 8);
  buffer.writeInt16LE(Math.round(bv * 1000), at + 10);
});
await writeFile(join(import.meta.dirname, '../public/data/stars.bin'), buffer);
console.log(`${stars.length} 颗恒星，${(buffer.length / 1024).toFixed(0)} KB`);
