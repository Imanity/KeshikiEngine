import { describe, expect, it } from 'vitest';
import catalog from '../../../public/data/catalog.json' with { type: 'json' };
import { type CatalogRow, createSearch, fromRow } from './catalog.ts';
import { CONSTELLATIONS } from './constellations.ts';
import { LANGUAGES, nameIn } from './language.ts';
import { BODIES } from './sky-object.ts';

const search = createSearch((catalog as CatalogRow[]).map(fromRow));
const translate = (query: string) => {
  const [object] = search(query, 1);
  return LANGUAGES.map((language) => nameIn(language, object));
};

describe('三种语言的名称', () => {
  it.each([
    ['织女星', ['织女星', 'Vega', 'ベガ']],
    ['M31', ['仙女座星系', 'Andromeda Galaxy', 'アンドロメダ銀河']],
    ['M45', ['昴星团', 'Pleiades', 'プレアデス星団']],
    // 没有通行名称的，三种语言都用编号
    ['M34', ['M 34', 'M 34', 'M 34']],
    // 没有日文名的沿用编号
    ['IC 443', ['水母星云', 'Jellyfish Nebula', 'IC 443']],
  ])('%s', (query, expected) => {
    expect(translate(query)).toEqual(expected);
  });

  it('可以用日文名搜索', () => {
    expect(search('シリウス', 1)[0].names[0]).toBe('天狼星');
  });

  it('太阳系天体与 88 个星座都有三种名称', () => {
    const { names, translations } = BODIES.Jupiter;
    expect([names[0], translations?.en, translations?.ja]).toEqual(['木星', 'Jupiter', '木星']);
    const constellations = Object.values(CONSTELLATIONS);
    expect(constellations).toHaveLength(88);
    for (const names of constellations) {
      expect(names.zh).toMatch(/座$/);
      expect(names.ja).toMatch(/座$/);
      expect(names.en).toMatch(/^[A-Z][a-z]/);
    }
  });
});
