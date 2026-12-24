import { expect, it } from 'vitest';
import { createQueue } from './queue.ts';

it('同时进行的不超过上限，失败的也会让出位置', async () => {
  const enqueue = createQueue(3);
  let [running, most] = [0, 0];
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, (_, i) =>
      enqueue(async () => {
        most = Math.max(most, ++running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running--;
        if (i % 4 === 0) throw new Error('失败');
        return i;
      }),
    ),
  );
  expect(most).toBe(3);
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(15);
});
