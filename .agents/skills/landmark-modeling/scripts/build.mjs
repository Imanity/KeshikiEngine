/**
 * 由建模脚本重新生成几座地标：Blender 导出 GLB → 打包并更新目录 → 修正目录与登记的格式。
 * node build.mjs <id> …
 * 找不到 Blender 时，以环境变量 BLENDER 给出可执行文件的位置。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, globSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../../../..');
const INSTALLED = [
  '{C,D,E}:/Program Files/Blender Foundation/Blender */blender.exe',
  '/Applications/Blender.app/Contents/MacOS/Blender',
  '/usr/bin/blender',
  '/snap/bin/blender',
];

function findBlender() {
  const found = process.env.BLENDER
    ? [process.env.BLENDER]
    : INSTALLED.flatMap((each) => globSync(each));
  const blender = found.filter(existsSync).sort().at(-1);
  if (!blender) throw new Error('没有找到 Blender，请以环境变量 BLENDER 给出它的位置');
  return blender;
}

/** 平时不显示输出，出错时才原样给出 */
function run(program, parameters) {
  try {
    return execFileSync(program, parameters, { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
  } catch (error) {
    console.error(error.stdout, error.stderr);
    process.exit(1);
  }
}

const ids = process.argv.slice(2);
if (ids.length === 0) throw new Error('用法：node build.mjs <id> …');
const exporting = ['--background', '--factory-startup', '--python-exit-code', '1', '--python'];
const output = run(findBlender(), [...exporting, 'landmarks/export.py', '--', ...ids]);
// 建模脚本中以「·」开头的行是给人看的
for (const line of output.split(/\r?\n/)) if (line.startsWith('·')) console.log(line);
process.stdout.write(run(process.execPath, ['tools/build-landmarks.ts', ...ids]));
run(process.execPath, [
  'node_modules/@biomejs/biome/bin/biome',
  'format',
  '--write',
  'src/core/buildings/landmarks.json',
  ...ids.map((id) => `landmarks/${id}.json`),
]);
