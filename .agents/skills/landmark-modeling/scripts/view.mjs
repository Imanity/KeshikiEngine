/**
 * 用演示页拍下某些机位，等载入完毕才截图。
 *
 * node view.mjs 输出目录 '[{"name":"beach","lat":..,"lon":..,"az":..,"alt":..,"f":35,"h":2,"t":"2026-12-26T02:00Z"}]'
 *     也可以给出写着同样内容的 JSON 文件。az、alt 为度，f 为等效焦距，h 为离地高度，米。
 * node view.mjs 输出目录 --photos <id> [照片名 …]
 *     按 landmarks/photos/<id>.json 中求得的机位与拍摄的时刻取景，并与照片左右并排。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { photoShots, shoot } from './shoot.mjs';

const [folder, given, id, ...names] = process.argv.slice(2);
if (!given) throw new Error('用法见文件开头');
const shots =
  given === '--photos'
    ? photoShots(id, names)
    : JSON.parse(existsSync(given) ? readFileSync(given, 'utf8') : given);

mkdirSync(folder, { recursive: true });
const pairing = { type: 'image/jpeg', quality: 0.88, maxWidth: Infinity, maxHeight: Infinity };
await shoot(shots, pairing, ({ shot, picture, pair }) => {
  writeFileSync(join(folder, `${shot.name}.png`), picture);
  if (pair) writeFileSync(join(folder, `${shot.name}-pair.jpg`), pair);
});
