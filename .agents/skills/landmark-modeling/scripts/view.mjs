/**
 * 用演示页拍下某些机位，等载入完毕才截图。
 *
 * node view.mjs 输出目录 '[{"name":"beach","lat":..,"lon":..,"az":..,"alt":..,"f":35,"h":2,"t":"2026-12-26T02:00Z"}]'
 *     也可以给出写着同样内容的 JSON 文件。az、alt 为度，f 为等效焦距，h 为离地高度，米。
 * node view.mjs 输出目录 --photos <id> [照片名 …]
 *     按 landmarks/photos/<id>.json 中求得的机位与拍摄的时刻取景，并与照片左右并排。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const ROOT = resolve(import.meta.dirname, '../../../..');
/** 没有下载、也没有新的画面要换，持续这么久才算载入完毕，毫秒 */
const QUIET_MS = 4000;
const PATIENCE_MS = 60_000;
/** 同时打开的页面；再多则显卡编译着色器反而更慢 */
const AT_ONCE = 3;

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** 照片的机位以地标处的地面为零点，h 须等载入地形后才能换算成离地高度 */
function photoShots(id, names) {
  const { latitude, longitude } = readJson(join(ROOT, `landmarks/${id}.json`));
  const { photos } = readJson(join(ROOT, `landmarks/photos/${id}.json`));
  const turn = 180 / Math.PI / 6_378_137;
  return Object.entries(photos)
    .filter(([name]) => names.length === 0 || names.includes(name))
    .map(([name, { camera, size, file, time = '2026-06-21T03:00Z' }]) => ({
      name: `${id}-${name}`,
      width: size[0],
      height: size[1],
      lat: latitude + camera.at[1] * turn,
      lon: longitude + (camera.at[0] * turn) / Math.cos((latitude * Math.PI) / 180),
      az: camera.azimuth,
      alt: camera.altitude,
      roll: camera.roll,
      f: (camera.focalPx / size[0]) * 36,
      fill: 1,
      t: time,
      photo: join(ROOT, '.cache/landmarks-refs', id, file),
      above: { latitude, longitude, upM: camera.at[2] },
    }));
}

const [folder, given, id, ...names] = process.argv.slice(2);
if (!given) throw new Error('用法见文件开头');
const shots =
  given === '--photos'
    ? photoShots(id, names)
    : JSON.parse(existsSync(given) ? readFileSync(given, 'utf8') : given);

mkdirSync(folder, { recursive: true });
const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0 } });
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--ignore-gpu-blocklist'],
});

/** 使眼睛高出地标处的地面 upM */
async function raiseEye(page, above) {
  await page.waitForFunction(() => window.scene?.getState().terrain?.status === 'ready');
  await page.evaluate(async ({ latitude, longitude, upM }) => {
    const { smoothGroundAt } = await import('/src/core/terrain/ground-levels.ts');
    const { surveyedFoot } = await import('/src/core/buildings/grounds.ts');
    const { LANDMARKS } = await import('/src/core/buildings/landmark.ts');
    const { terrain, outlook } = window.scene.getState();
    const { levels } = terrain.ground;
    const at = [latitude, longitude].map((degrees) => (degrees * Math.PI) / 180);
    const landmark = LANDMARKS.find(
      (each) => Math.hypot(each.latitude - at[0], each.longitude - at[1]) < 1e-9,
    );
    const footM = landmark ? surveyedFoot(landmark) : null;
    const groundM =
      footM === null ? smoothGroundAt(levels, ...at) : footM - levels[0].groundElevationM;
    window.scene.setState({ outlook: { ...outlook, eyeHeightM: Math.max(1, upM + groundM) } });
  }, above);
}

const dataUrl = (path) => `data:image/jpeg;base64,${readFileSync(path).toString('base64')}`;

async function take({ name, width = 1200, height = 800, photo, above, ...view }) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (error) => console.log(`${name} 出错：${error.message}`));
  const address = new URL('/', server.resolvedUrls.local[0]);
  for (const [key, value] of Object.entries(view)) address.searchParams.set(key, value);
  await page.goto(address.href);
  if (above) await raiseEye(page, above);
  const settled = await page
    .waitForFunction(
      (quietMs) => {
        const { downloads, terrain, sources } = window.scene?.getState() ?? {};
        // 地面先用略去倒影与山脊平滑的着色器，完整的编好之后再拍
        const isDraft = sources?.groundDetail !== 'ready';
        const busy = isDraft || terrain?.status !== 'ready' || Object.keys(downloads).length > 0;
        if (busy || !window.quietSince) window.quietSince = performance.now();
        return performance.now() - window.quietSince > quietMs;
      },
      QUIET_MS,
      { timeout: PATIENCE_MS, polling: 250 },
    )
    .then(() => '')
    .catch(() => '（未等到载入完毕）');
  const file = join(folder, `${name}.png`);
  await page.screenshot({ path: file });
  if (photo) {
    const image = (path) => `<img src="${dataUrl(path)}" width="${width}" height="${height}">`;
    await page.setViewportSize({ width: 2 * width, height });
    await page.setContent(`<body style="margin:0;display:flex">${image(photo)}${image(file)}`);
    writeFileSync(
      join(folder, `${name}-pair.jpg`),
      await page.screenshot({ type: 'jpeg', quality: 88 }),
    );
  }
  await page.close();
  console.log(`${name}${settled}`);
}

const waiting = [...shots];
const worker = async () => {
  for (let shot = waiting.shift(); shot; shot = waiting.shift()) await take(shot);
};
await Promise.all(Array.from({ length: AT_ONCE }, worker));
await browser.close();
await server.close();
