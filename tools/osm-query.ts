import { createHash } from 'node:crypto';
import { fetchCached } from './fetch-cached.ts';

/** 弗赖堡大学的 QLever 服务，收录 OpenStreetMap 全部数据 */
const ENDPOINT = 'https://qlever.dev/api/osm-planet';
const PREFIXES = `
PREFIX key: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
`;
const OSM = 'https://www.openstreetmap.org/';
/** 每分钟只给 30 秒的查询时间，超出时答复 429 */
const PATIENCE = 12;
const BREAK_MS = 15_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 去掉 RDF 的引号、语言与类型，地址只留编号 */
const plain = (term: string) =>
  term
    .replace(/^"(.*)"(@[\w-]+|\^\^\S+)?$/, '$1')
    .replace(/^<(.*)>$/, '$1')
    .replace(OSM, '')
    .replaceAll('\\"', '"');

/** 一次 SPARQL 查询，逐行依次给出各列；没有值时为空。结果留在 .cache/ 中 */
export async function queryOsm(query: string): Promise<string[][]> {
  const name = createHash('sha1').update(query).digest('hex').slice(0, 16);
  const init = {
    method: 'POST',
    headers: {
      'content-type': 'application/sparql-query',
      accept: 'text/tab-separated-values',
    },
    body: PREFIXES + query,
  };
  for (let attempt = 1; ; attempt++) {
    try {
      const file = await fetchCached(ENDPOINT, `osm/${name}.tsv`, init);
      if (!file) throw new Error('查询服务不存在');
      const [, ...rows] = file.toString('utf8').trimEnd().split('\n');
      return rows.map((row) => row.split('\t').map(plain));
    } catch (error) {
      if (attempt === PATIENCE) throw error;
      await pause(BREAK_MS);
    }
  }
}

/** 逐批查询一些对象；query 的参数为这一批的编号 */
export async function queryEach(ids: string[], query: (batch: string) => string) {
  const rows: string[][] = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = ids.slice(i, i + BATCH).map((id) => `<${OSM}${id}>`);
    rows.push(...(await queryOsm(query(batch.join(' ')))));
  }
  return rows;
}
const BATCH = 1000;
