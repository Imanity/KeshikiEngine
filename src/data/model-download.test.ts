import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RAD } from '../core/math/vec3.ts';
import { downloadModels, MODEL_BUDGET_BYTES } from './model-download.ts';

const TOKYO = { latitude: 35.69 * RAD, longitude: 139.69 * RAD };
const never = new AbortController().signal;

/** 机位所在的一块，高 heightM */
const block = (uri: string, heightM: number) => {
  const { latitude: north, longitude: east } = TOKYO;
  const region = [east - 1e-5, north - 1e-5, east + 1e-5, north + 1e-5, 0, heightM];
  return { boundingVolume: { region }, content: { uri } };
};
const directory = (children: object[]) => ({
  root: { boundingVolume: block('', 300).boundingVolume, children },
});

/** 各网址的内容：对象为目录，数字为瓦片的字节数 */
function serve(files: Record<string, object | number>) {
  const requested: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    const name = url.split('/').at(-1) ?? '';
    requested.push(name);
    const file =
      name === 'tileset.json' ? directory([block('https://a.test/city.json', 300)]) : files[name];
    if (file === undefined) return new Response(null, { status: 404 });
    if (typeof file === 'object') return Response.json(file);
    // 只声明大小，不必真的占用那么多内存
    return new Response('tile', { headers: { 'content-length': String(file) } });
  });
  return requested;
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('先下载看上去最高的，缺的一块不影响其余的', async () => {
  const city = directory([block('low.glb', 20), block('gone.glb', 90), block('high.glb', 200)]);
  const requested = serve({ 'city.json': city, 'low.glb': 4, 'high.glb': 4 });
  const progress: number[] = [];
  const loaded = await downloadModels(TOKYO, never, (fraction) => progress.push(fraction));
  expect(requested).toEqual(['tileset.json', 'city.json', 'high.glb', 'gone.glb', 'low.glb']);
  expect(loaded).toHaveLength(2);
  expect(loaded[0].city).toBe('https://a.test/city.json');
  expect(progress.at(-1)).toBeCloseTo(2 / 3);
});

it('放不下的瓦片不下载', async () => {
  const names = ['a', 'b', 'c'].map((name) => `${name}.glb`);
  const city = directory(names.map((name, i) => block(name, 200 - i)));
  const half = 0.6 * MODEL_BUDGET_BYTES;
  serve({ 'city.json': city, 'a.glb': half, 'b.glb': half, 'c.glb': 0.3 * MODEL_BUDGET_BYTES });
  expect(await downloadModels(TOKYO, never, () => {})).toHaveLength(2);
});

it('日本以外不查询目录；目录取不到时报错', async () => {
  const requested = serve({});
  expect(await downloadModels({ latitude: 0.5, longitude: 0 }, never, () => {})).toEqual([]);
  expect(requested).toEqual([]);
  await expect(downloadModels(TOKYO, never, () => {})).rejects.toThrow('404');
});
