/**
 * 编译到 dist/：逐文件的 JavaScript 与类型声明，着色器原样复制。
 * 不在这里打包：Worker 与着色器由应用的 Vite 处理，见 src/vite-plugin.ts。
 */
import { execFileSync } from 'node:child_process';
import { cp, glob, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const [SOURCE, OUTPUT] = [join(ROOT, 'src'), join(ROOT, 'dist')];

await rm(OUTPUT, { recursive: true, force: true });
const tsc = join(ROOT, 'node_modules/typescript/bin/tsc');
execFileSync(process.execPath, [tsc, '-p', join(ROOT, 'tsconfig.build.json')], {
  stdio: 'inherit',
});

for await (const path of glob('**/*.glsl', { cwd: SOURCE }))
  await cp(join(SOURCE, path), join(OUTPUT, path));

// tsc 只改写 import 中的扩展名
for await (const path of glob('**/*.js', { cwd: OUTPUT })) {
  const file = join(OUTPUT, path);
  const code = await readFile(file, 'utf8');
  const rewritten = code.replaceAll(/(new URL\('[^']+)\.ts'/g, "$1.js'");
  if (rewritten !== code) await writeFile(file, rewritten);
}

// core 不依赖浏览器：逐个载入，确认在 Node 中可用
for await (const path of glob('core/**/*.js', { cwd: OUTPUT }))
  await import(pathToFileURL(join(OUTPUT, path)).href);
