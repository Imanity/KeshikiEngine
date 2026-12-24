import { expect, it } from 'vitest';
import { facadeOf, isTower, parseColor, usageClass } from './appearance.ts';
import { cityLikeness, guessHeight, statedBottom, statedHeight } from './height.ts';

it('颜色由 sRGB 换算为反照率，认不出的不用', () => {
  expect(parseColor('#fff')?.[0]).toBeCloseTo(0.8);
  expect(parseColor('#808080')?.[1]).toBeCloseTo(0.8 * 0.2159, 3);
  expect(parseColor('red')).toBeNull();
  expect(parseColor(undefined)).toBeNull();
});

it('铁塔不开窗：占地虽大，平均截面很细', () => {
  // 由 PLATEAU 的模型量得的平均截面与高度：晴空塔、东京塔，以及横滨与西新宿最细长的高楼
  expect([isTower(2666 * 635, 635), isTower(855 * 332, 332)]).toEqual([true, true]);
  expect([isTower(999 * 253, 253), isTower(1331 * 212, 212)]).toEqual([false, false]);
  expect(facadeOf({ class: usageClass('業務施設') }, 2000, 0, 60)).toBe('curtain');
  expect(facadeOf({ class: usageClass('共同住宅') }, 2000, 0, 60)).toBe('windows');
});

it('按用途、大小与高度选择外墙', () => {
  expect(facadeOf({}, 600, 0, 18)).toBe('windows');
  expect(facadeOf({}, 3000, 250, 300)).toBe('curtain');
  expect(facadeOf({ class: 'office' }, 1500, 0, 60)).toBe('curtain');
  expect(facadeOf({ class: 'warehouse' }, 5000, 0, 12)).toBe('blank');
  // 东方明珠的立柱：直径 9 m，高 260 m
  expect(facadeOf({}, 64, 0, 260)).toBe('blank');
  // 上海环球金融中心的一角
  expect(facadeOf({ facade_material: 'glass' }, 546, 0, 430)).toBe('curtain');
});

it('高度依次取自标注的高度、层数，最后才估计', () => {
  expect(statedHeight({ height: 88, num_floors: 3 })).toBe(88);
  expect(statedHeight({ num_floors: 10 })).toBeCloseTo(33);
  expect(statedHeight({})).toBeNull();
  expect(statedBottom({ min_height: 12, min_floor: 9 })).toBe(12);
});

it('估计的高度：小镇里的大房子不当作高楼', () => {
  const town = cityLikeness([...Array(95).fill(120), ...Array(5).fill(600), ...Array(50).fill(20)]);
  const city = cityLikeness([...Array(60).fill(120), ...Array(40).fill(600)]);
  expect([town, city]).toEqual([0, 1]);
  expect(guessHeight(undefined, 600, town, 0.5)).toBe(10);
  expect(guessHeight(undefined, 600, city, 0.5)).toBe(23);
  expect(guessHeight(undefined, 1000, city, 0)).toBeLessThan(guessHeight(undefined, 1000, city, 1));
});
