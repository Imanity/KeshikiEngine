import { expect, it } from 'vitest';
import { arrangeLabels, type LabelPlacement, type LabelRequest } from './labels.ts';

const [WIDTH, HEIGHT] = [800, 600];

/** 可复现的伪随机数 */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

const crowd = (seed: number, count: number) => {
  const next = random(seed);
  return Array.from(
    { length: count },
    (_, i): LabelRequest => ({
      id: `${i}`,
      x: next() * 900 - 50,
      y: next() * 700 - 50,
      width: 20 + next() * 80,
      height: 16,
      gap: i % 5 ? 6 : null,
      priority: next(),
    }),
  );
};

const boxesOf = (requests: LabelRequest[], placed: Map<string, LabelPlacement>) =>
  requests.flatMap(({ id, width, height }) => {
    const at = placed.get(id);
    return at ? [{ ...at, right: at.left + width, bottom: at.top + height }] : [];
  });

it('文字互不重叠，且完整落在画面内', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const requests = crowd(seed, 400);
    const boxes = boxesOf(requests, arrangeLabels(requests, WIDTH, HEIGHT, new Map()));
    expect(boxes.length).toBeGreaterThan(60);
    for (const [i, a] of boxes.entries()) {
      expect(a.left >= 0 && a.top >= 0 && a.right <= WIDTH && a.bottom <= HEIGHT).toBe(true);
      for (const b of boxes.slice(i + 1))
        expect(
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
        ).toBe(true);
    }
  }
});

it('避开界面占用的区域', () => {
  const requests = crowd(7, 400);
  const panel = { left: 0, top: 400, right: 800, bottom: 600 };
  for (const { bottom } of boxesOf(
    requests,
    arrangeLabels(requests, WIDTH, HEIGHT, new Map(), [panel]),
  ))
    expect(bottom).toBeLessThanOrEqual(400);
});

it('放不下时保留更重要的', () => {
  const at = { x: 400, y: 300, width: 60, height: 16, gap: null };
  const placed = arrangeLabels(
    [
      { ...at, id: '次要', priority: 2 },
      { ...at, id: '重要', priority: 1 },
    ],
    WIDTH,
    HEIGHT,
    new Map(),
  );
  expect([...placed.keys()]).toEqual(['重要']);
});

it('沿用上一帧的方位', () => {
  const request = { id: 'a', x: 400, y: 300, width: 60, height: 16, gap: 6, priority: 1 };
  const previous = new Map([['a', { id: 'a', left: 0, top: 0, slot: 4 }]]);
  expect(arrangeLabels([request], WIDTH, HEIGHT, previous).get('a')?.slot).toBe(4);
  expect(arrangeLabels([request], WIDTH, HEIGHT, new Map()).get('a')?.slot).toBe(0);
});
