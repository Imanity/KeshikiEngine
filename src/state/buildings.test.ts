import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flatSkyline, STANDING } from '../core/terrain/skyline.ts';
import { type BuildingEvents, type Buildings, loadBuildings } from '../data/buildings.ts';
import { runBuildings } from './buildings.ts';
import { fakeScene } from './fake-scene.ts';

vi.mock('../data/buildings.ts', () => ({ loadBuildings: vi.fn() }));

const named = (name: string) => ({ count: name.length, modelled: 0 }) as Buildings;
const [LANDMARKS, TOWN] = [named('精模'), named('地图上的建筑')];

let { scene } = fakeScene();
let stop: () => void;
let events: BuildingEvents = {};
let settle = { resolve: () => {}, reject: (_: Error) => {} };
const later = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
const send = (buildings: Buildings, partial: boolean) =>
  events.onTown?.({ buildings, lowered: null, partial });

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(loadBuildings).mockImplementation((_, __, given) => {
    events = given;
    return new Promise((resolve, reject) => {
      settle = { resolve, reject };
    });
  });
  ({ scene } = fakeScene());
  scene.setState(({ terrain }) => ({
    terrain: {
      ...terrain,
      status: 'ready',
      outlook: scene.getState().outlook,
      skyline: flatSkyline(STANDING),
      ground: { levels: [], bare: false } as unknown as typeof terrain.ground,
    },
  }));
  stop = runBuildings(scene);
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('地图上的建筑载到之前先画地标的精细模型，仍算在载入', async () => {
  send(LANDMARKS, true);
  expect(scene.getState().buildings).toEqual({ status: 'loading', items: LANDMARKS });
  send(TOWN, false);
  expect(scene.getState().buildings).toEqual({ status: 'ready', items: TOWN });
  settle.resolve();
  await later();
  expect(scene.getState().buildings.items).toBe(TOWN);
});

it('地图上的建筑载不到时，地标的精细模型仍留在画面中', async () => {
  send(LANDMARKS, true);
  settle.reject(new Error('signal timed out'));
  await later();
  expect(scene.getState().buildings).toEqual({ status: 'unavailable', items: LANDMARKS });
});

it('画面中已有附近的建筑时，不为自带的模型而撤下', () => {
  scene.setState({ buildings: { status: 'loading', items: TOWN } });
  send(LANDMARKS, true);
  expect(scene.getState().buildings.items).toBe(TOWN);
});
