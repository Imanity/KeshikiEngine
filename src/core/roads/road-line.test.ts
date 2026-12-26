import { expect, it } from 'vitest';
import { clipLine } from './clip-line.ts';
import { describeRoad } from './road-line.ts';

it('隧道、地下与不认得的不画', () => {
  expect(describeRoad({ class: 'primary', brunnel: 'tunnel' })).toBeNull();
  expect(describeRoad({ class: 'primary', layer: -1 })).toBeNull();
  expect(describeRoad({ class: 'ferry' })).toBeNull();
});

it('干道有标线，单向的没有中线；小街没有标线', () => {
  expect(describeRoad({ class: 'primary' })?.surface).toBe('twoWay');
  expect(describeRoad({ class: 'primary', oneway: 1 })?.surface).toBe('oneWay');
  expect(describeRoad({ class: 'motorway', ramp: 1 })?.surface).toBe('oneWay');
  expect(describeRoad({ class: 'minor' })?.surface).toBe('plain');
});

it('城里的步道是铺装的，山间的小径不是', () => {
  expect(describeRoad({ class: 'path', subclass: 'footway' })?.surface).toBe('walkway');
  expect(describeRoad({ class: 'path', subclass: 'path' })?.surface).toBe('unpaved');
  expect(describeRoad({ class: 'track' })?.surface).toBe('unpaved');
});

it('桥至少在第一层', () => {
  expect(describeRoad({ class: 'primary' })?.deckLayer).toBe(0);
  expect(describeRoad({ class: 'primary', brunnel: 'bridge' })?.deckLayer).toBe(1);
  expect(describeRoad({ class: 'primary', brunnel: 'bridge', layer: 3 })?.deckLayer).toBe(3);
});

it('越过瓦片的线截到边上，出去又回来的分成两段', () => {
  const line = [
    { x: 50, y: 50 },
    { x: 150, y: 50 },
    { x: 150, y: 80 },
    { x: 50, y: 80 },
  ];
  expect(clipLine(line, 100)).toEqual([
    [
      [50, 50],
      [100, 50],
    ],
    [
      [100, 80],
      [50, 80],
    ],
  ]);
  expect(
    clipLine(
      [
        { x: -5, y: 5 },
        { x: -1, y: 9 },
      ],
      100,
    ),
  ).toEqual([]);
});
