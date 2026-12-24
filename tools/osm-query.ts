import { sparql } from './sparql.ts';

/** 弗赖堡大学的 QLever 服务，收录 OpenStreetMap 全部数据 */
const SERVICE = {
  endpoint: 'https://qlever.dev/api/osm-planet',
  folder: 'osm',
  prefixes: `
PREFIX key: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
`,
};
const OSM = 'https://www.openstreetmap.org/';

/** 同 sparql；地址只留编号 */
export const queryOsm = async (query: string) =>
  (await sparql(SERVICE, query)).map((row) => row.map((term) => term.replace(OSM, '')));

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
