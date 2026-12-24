import { expect, it } from 'vitest';
import { createSearch } from './catalog.ts';

const search = createSearch([
  { names: ['仙女座星系', 'M 31', 'NGC 224', 'Andromeda Galaxy'], magnitude: 3.4 },
  { names: ['M 3', 'NGC 5272'], magnitude: 6.2 },
  { names: ['三角座星系', 'M 33', 'NGC 598'], magnitude: 5.7 },
  { names: ['织女一', '织女', 'Vega', 'α Lyr'], magnitude: 0 },
  { names: ['天狼', 'Sirius', 'α CMa'], magnitude: -1.4 },
  { names: ['Bode’s Galaxy', 'M 81'], magnitude: 6.9 },
]);
const first = (text: string) => search(text, 5)[0]?.names[0];

it('忽略大小写、空格与「Messier」等写法差异', () => {
  for (const text of ['M31', 'm 31', 'Messier 31', 'messier31', 'ngc224', 'andromeda'])
    expect(first(text)).toBe('仙女座星系');
  expect(first("bode's")).toBe('Bode’s Galaxy');
});

it('中文名可带「星」字', () => {
  expect(first('天狼星')).toBe('天狼');
  expect(first('织女星')).toBe('织女一');
});

it('完全相同的排在开头相同的之前，同档中亮的在前', () => {
  expect(search('m3', 5).map(({ names }) => names[0])).toEqual(['M 3', '仙女座星系', '三角座星系']);
  expect(search('星系', 5).map(({ names }) => names[0])).toEqual(['仙女座星系', '三角座星系']);
});

it('空白与无匹配时返回空列表', () => {
  expect(search('  ', 5)).toEqual([]);
  expect(search('不存在', 5)).toEqual([]);
});
