import { createHash } from 'node:crypto';
import { fetchCached } from './fetch-cached.ts';

/** 每分钟只给有限的查询时间，超出时答复 429 */
const PATIENCE = 12;
const BREAK_MS = 15_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 去掉 RDF 的引号、语言与类型 */
const plain = (term: string) =>
  term
    .replace(/^"(.*)"(@[\w-]+|\^\^\S+)?$/, '$1')
    .replace(/^<(.*)>$/, '$1')
    .replaceAll('\\"', '"');

interface Service {
  endpoint: string;
  /** 结果留在 .cache/ 的这个目录中 */
  folder: string;
  /** 加在每次查询之前 */
  prefixes?: string;
}

/** 一次 SPARQL 查询，逐行依次给出各列；没有值时为空 */
export async function sparql({ endpoint, folder, prefixes = '' }: Service, query: string) {
  const name = createHash('sha1').update(query).digest('hex').slice(0, 16);
  const init = {
    method: 'POST',
    headers: {
      'content-type': 'application/sparql-query',
      accept: 'text/tab-separated-values',
      // 维基数据拒绝没有说明来意的程序
      'user-agent': 'Mozilla/5.0 (compatible; catalog build script)',
    },
    body: prefixes + query,
  };
  for (let attempt = 1; ; attempt++) {
    try {
      const file = await fetchCached(endpoint, `${folder}/${name}.tsv`, init);
      if (!file) throw new Error('查询服务不存在');
      const [, ...rows] = file.toString('utf8').trimEnd().split('\n');
      return rows.map((row) => row.split('\t').map(plain));
    } catch (error) {
      if (attempt === PATIENCE) throw error;
      await pause(BREAK_MS);
    }
  }
}
