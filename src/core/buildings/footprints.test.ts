import { expect, it } from 'vitest';
import { boxes, placed } from './box.fixture.ts';
import { Footprints, fallsShort } from './footprints.ts';

const square = (west: number, south: number, size: number) => [
  { x: west, y: south },
  { x: west + size, y: south },
  { x: west + size, y: south + size },
  { x: west, y: south + size },
];

it('地图上的楼，大半已有模型的由模型代替', () => {
  const footprints = new Footprints();
  expect(footprints.replacing(square(0, 0, 20))).toBeNull();
  const size = { width: 40, depth: 40, bottom: 0, top: 30 };
  const mesh = boxes(
    { ...size, west: -300, south: 100 },
    { ...size, west: -260, south: 100, feature: 1 },
    { ...size, west: 500, south: 0, feature: 2 },
  );
  footprints.mark(mesh, [placed({ owner: 7 }), placed({ owner: 8 }), undefined]);
  expect(footprints.ownerAt(-280, 120)).toBe(7);
  expect(footprints.ownerAt(-200, 120)).toBeNull();
  // 没有画出的不算
  expect(footprints.ownerAt(520, 20)).toBeNull();

  expect(footprints.replacing(square(-298, 102, 36))).toBe(7);
  // 横跨两栋时取占地多的一栋
  expect(footprints.replacing(square(-275, 102, 36))).toBe(8);
  // 只有一角有模型
  expect(footprints.replacing(square(-320, 80, 40))).toBeNull();
});

it('塔楼只占轮廓的一部分时也算在内，沾到边的邻楼不算', () => {
  const footprints = new Footprints();
  const mesh = boxes(
    { west: 0, south: 0, width: 60, depth: 40, bottom: 0, top: 30 },
    { west: 60, south: 0, width: 20, depth: 40, bottom: 0, top: 200, feature: 1 },
    { west: 80, south: 0, width: 80, depth: 80, bottom: 0, top: 90, feature: 2 },
  );
  footprints.mark(mesh, [placed({ owner: 3 }), placed({ owner: 4 }), placed({ owner: 5 })]);
  const outline = [
    { x: 0, y: 0 },
    { x: 84, y: 0 },
    { x: 84, y: 40 },
    { x: 0, y: 40 },
  ];
  expect(footprints.replacing(outline)).toBe(3);
  expect(footprints.within(outline).sort()).toEqual([3, 4]);
});

it('模型缺了高楼时看得出来；地图没有标注高度时无从比较', () => {
  // 大阪梅田双塔南馆：2022 年建成，模型中仍是较矮的旧楼
  expect(fallsShort(78, 189)).toBe(true);
  expect(fallsShort(247, 237)).toBe(false);
  expect(fallsShort(12, 0)).toBe(false);
});

it('细长的小片按各边的中点判断', () => {
  const footprints = new Footprints();
  footprints.fill(
    [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 0, y: 60 },
    ],
    2,
  );
  // 地图上东京塔的一条塔腿：最宽处半米，尖的一头在里面，宽的一头伸到外面
  const leg = [
    { x: 58, y: 11 },
    { x: 24, y: 9 },
    { x: 58, y: 11.5 },
  ];
  expect(footprints.replacing(leg)).toBe(2);
  expect(footprints.replacing(leg.map(({ x, y }) => ({ x: x + 40, y })))).toBeNull();
});
