import { glob, readFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Plugin, searchForWorkspaceRoot } from 'vite';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = join(PACKAGE, 'public');
const DATA = join(PUBLIC, 'data') + sep;
const TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.json': 'application/json' };

/** 在浏览器中用到的依赖。开发服务器预先打包，免得途中发现新的而重新载入 */
export const DEPENDENCIES = [
  '@mapbox/vector-tile',
  '@photostructure/tz-lookup',
  'astronomy-engine',
  'earcut',
  'healpix-ts',
  'pbf',
  'pmtiles',
  'satellite.js',
  'three',
];

/** satellite.js 的总入口还导出批量计算用的 wasm 与 Worker；这里用不到，换成空模块 */
const UNUSED = { id: /^\.\/wasm\/index\.js$/, importer: /satellite\.js\/dist\/index\.js$/ };
const EMPTY = '\0keshiki-engine:empty';

/** 应用的 Vite 须加上此插件：提供静态数据，并让 Worker 与着色器由应用打包。 */
export const keshikiEngine = (): Plugin => ({
  name: 'keshiki-engine',
  config: ({ root = process.cwd() }) => ({
    optimizeDeps: {
      exclude: ['keshiki-engine'],
      include: DEPENDENCIES.map((name) => `keshiki-engine > ${name}`),
    },
    // 链接到本机的仓库时，文件在应用的目录之外
    server: { fs: { allow: [searchForWorkspaceRoot(root), PACKAGE] } },
  }),
  resolveId: {
    order: 'pre',
    filter: { id: UNUSED.id },
    handler: (_, importer) => (UNUSED.importer.test(importer ?? '') ? EMPTY : null),
  },
  load: (id) => (id === EMPTY ? 'export {};' : null),
  configureServer({ config, middlewares }) {
    middlewares.use(`${config.base}data`, async ({ url = '' }, response) => {
      const path = join(DATA, decodeURIComponent(url.split('?')[0]));
      const content = path.startsWith(DATA) ? await readFile(path).catch(() => null) : null;
      response.statusCode = content ? 200 : 404;
      response.setHeader('Content-Type', TYPES[extname(path)] ?? 'application/octet-stream');
      response.end(content);
    });
  },
  async generateBundle() {
    for await (const path of glob('data/**/*.*', { cwd: PUBLIC })) {
      const source = await readFile(join(PUBLIC, path));
      this.emitFile({ type: 'asset', fileName: path.replaceAll('\\', '/'), source });
    }
  },
});
