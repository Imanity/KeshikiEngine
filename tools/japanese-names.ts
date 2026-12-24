import { sparql } from './sparql.ts';

/** 维基数据官方的查询服务；数据为 CC0 */
const SERVICE = { endpoint: 'https://query.wikidata.org/sparql', folder: 'wikidata' };
const BATCH = 300;

/** 含假名或汉字的才算日文名，其余只是编号 */
const isJapanese = (name: string) =>
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name);

/** 恒星的编号（如 HIP 91262）→ 日文名；没有的不在其中 */
export async function loadJapaneseNames(codes: string[]) {
  const names = new Map<string, string>();
  for (let i = 0; i < codes.length; i += BATCH) {
    const batch = codes.slice(i, i + BATCH).map((code) => `"${code}"`);
    const rows = await sparql(
      SERVICE,
      `SELECT ?code ?name WHERE {
  VALUES ?code { ${batch.join(' ')} }
  ?item wdt:P528 ?code ; rdfs:label ?name .
  FILTER(LANG(?name) = "ja")
} ORDER BY ?code ?item`,
    );
    for (const [code, label] of rows) {
      const name = label.replace(/ \(.*\)$/, ''); // 「アンサー (恒星)」
      if (isJapanese(name) && !names.has(code)) names.set(code, name);
    }
  }
  return names;
}
