/** 用演示页拍下某些机位，等载入完毕才截图；view.mjs 与 gallery.mjs 共用。 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

export const ROOT = resolve(import.meta.dirname, '../../../..');
/** 没有下载、也没有新的画面要换，持续这么久才算载入完毕，毫秒 */
const QUIET_MS = 4000;
const PATIENCE_MS = 60_000;
/** 同时打开的页面；再多则显卡编译着色器反而更慢 */
const AT_ONCE = 3;

export const readJson = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));

/** 照片的机位以地标处的地面为零点，h 须等载入地形后才能换算成离地高度 */
export function photoShots(id, names = []) {
  const { latitude, longitude } = readJson(`landmarks/${id}.json`);
  const { photos } = readJson(`landmarks/photos/${id}.json`);
  const missing = names.filter((name) => !photos[name]);
  if (missing.length > 0) throw new Error(`${id} 没有登记照片：${missing.join('、')}`);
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

/** 使眼睛高出地标处的地面 upM，返回离地的高度；求得的机位在地面以下时抬到 1 m */
async function raiseEye(page, above) {
  await page.waitForFunction(() => window.scene?.getState().terrain?.status === 'ready');
  return page.evaluate(async ({ latitude, longitude, upM }) => {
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
    const heightM = upM + groundM;
    const eyeHeightM = Math.max(1, heightM);
    window.scene.setState({ outlook: { ...outlook, eyeHeightM } });
    return { eyeHeightM, raisedM: eyeHeightM - heightM };
  }, above);
}

/** 返回是否等到了载入完毕 */
const settle = (page) =>
  page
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
    .then(() => true)
    .catch(() => false);

const dataUrl = (bytes, type) => `data:${type};base64,${bytes.toString('base64')}`;

/** 左照片、右引擎，缩到两张合计不超过 maxWidth 宽、maxHeight 高 */
async function sideBySide(page, photo, picture, { type, quality, maxWidth, maxHeight }) {
  await page.setContent('');
  const url = await page.evaluate(
    async ({ sources, type, quality, maxWidth, maxHeight }) => {
      const [left, right] = await Promise.all(
        sources.map(async (src) => {
          const image = Object.assign(new Image(), { src });
          await image.decode();
          return image;
        }),
      );
      const { width, height } = right;
      const scale = Math.min(1, maxWidth / (2 * width), maxHeight / height);
      const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
      const canvas = Object.assign(document.createElement('canvas'), { width: 2 * w, height: h });
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(left, 0, 0, w, h);
      context.drawImage(right, w, 0, w, h);
      return canvas.toDataURL(type, quality);
    },
    {
      sources: [dataUrl(readFileSync(photo), 'image/jpeg'), dataUrl(picture, 'image/png')],
      type,
      quality,
      maxWidth,
      maxHeight,
    },
  );
  return Buffer.from(url.split(',')[1], 'base64');
}

/**
 * 逐个拍下，每拍好一张便交给 done({ shot, picture, pair, eyeHeightM, settled })。
 * 有照片的另按 pairing 并排：type、quality，以及限制大小的 maxWidth、maxHeight。
 */
export async function shoot(shots, pairing, done) {
  const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0 } });
  await server.listen();
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-gpu', '--ignore-gpu-blocklist'],
  });

  async function take(shot) {
    const { name, width = 1200, height = 800, photo, above, ...view } = shot;
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', (error) => console.log(`${name} 出错：${error.message}`));
    const address = new URL('/', server.resolvedUrls.local[0]);
    for (const [key, value] of Object.entries(view)) address.searchParams.set(key, value);
    await page.goto(address.href);
    const { eyeHeightM, raisedM } = above
      ? await raiseEye(page, above)
      : { eyeHeightM: view.h, raisedM: 0 };
    // 取景的三分线画在标注层上，会横过照片
    if (photo) await page.addStyleTag({ content: '#view canvas + canvas { display: none }' });
    const settled = await settle(page);
    const picture = await page.screenshot();
    const pair = photo ? await sideBySide(page, photo, picture, pairing) : null;
    await page.close();
    const raised = raisedM > 1 ? `（机位低于地面，抬高了 ${raisedM.toFixed(1)} m）` : '';
    console.log(`${name}${raised}${settled ? '' : '（未等到载入完毕）'}`);
    done({ shot, picture, pair, eyeHeightM, settled });
  }

  const waiting = [...shots];
  const worker = async () => {
    for (let shot = waiting.shift(); shot; shot = waiting.shift()) await take(shot);
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
  } finally {
    await browser.close();
    await server.close();
  }
}
