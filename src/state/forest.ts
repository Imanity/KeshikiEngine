import type { Forest } from '../core/forest/forest.ts';
import type { GroundLevel } from '../core/terrain/ground-levels.ts';
import { loadForest } from '../data/forest.ts';
import {
  type Ground,
  isLookSettled,
  isNearby,
  reportDownload,
  type SceneState,
  type SceneStore,
} from './scene.ts';

/** 树要避开楼与路，因此等它们载入，或确定载不到 */
const isTownSettled = ({ layers, buildings, roads }: SceneState) =>
  !layers.buildings || (buildings.status !== 'loading' && roads.status !== 'loading');

/** 换上或撤下树林后的地形；此后须重新望一眼 */
const withForest = (ground: Ground, forest: Forest | null): Ground => ({
  ...ground,
  forest,
  surface: forest ? [forest.surface, ...ground.levels.slice(1)] : ground.levels,
});

/** 地形、建筑与道路就绪后，在四周种树。返回停止函数。 */
export function runForest(scene: SceneStore) {
  let controller = new AbortController();
  /** 现有的与正在种的树林，各立在哪一份地形上 */
  let made: { levels: GroundLevel[]; forest: Forest | null } | null = null;
  let making: GroundLevel[] | null = null;

  const stop = () => {
    controller.abort();
    making = null;
    reportDownload(scene, 'forest', null);
  };

  const load = async (state: SceneState, { levels }: Ground) => {
    stop();
    making = levels;
    controller = new AbortController();
    const { signal } = controller;
    const { home, place, outlook, layers, buildings, roads } = state;
    const report = (fraction: number) => reportDownload(scene, 'forest', fraction);
    report(0);
    try {
      const woodland = {
        levels: levels.map(({ normals: _, sky: __, ...level }) => level),
        roads: layers.buildings
          ? (roads.items?.levels.map(({ window, distances, kinds }) => ({
              window,
              distances,
              kinds,
            })) ?? null)
          : null,
        town:
          layers.buildings && buildings.items
            ? { site: buildings.items.site, walls: buildings.items.walls }
            : null,
        place: { latitude: place.latitude, longitude: place.longitude },
        outlook,
      };
      const { latitude, longitude } = home;
      const grown = await loadForest({ latitude, longitude, woodland }, signal, report);
      if (signal.aborted) return;
      made = { levels, forest: grown?.forest ?? null };
      const { terrain } = scene.getState();
      const forest = { status: 'ready', items: made.forest } as const;
      if (!grown || terrain.ground?.levels !== levels) scene.setState({ forest });
      else {
        // 其间若走开了几步，地形服务会再望一眼
        const ground = withForest(terrain.ground, grown.forest);
        scene.setState({
          forest,
          terrain: { ...terrain, ...grown.glance, place, outlook, ground },
        });
      }
    } catch (error) {
      if (signal.aborted) return;
      console.warn('树林未能载入', error);
      made = { levels, forest: null };
      scene.setState({ forest: { status: 'unavailable', items: null } });
    }
    if (!signal.aborted) stop();
  };

  const refresh = (state: SceneState) => {
    const { terrain, layers } = state;
    const { ground } = terrain;
    if (!ground || terrain.status !== 'ready') return;
    const isMade = made?.levels === ground.levels;
    const shown = layers.forest && isMade ? (made?.forest ?? null) : null;
    if (shown !== ground.forest)
      // 换掉 place，地形服务便会重新望一眼
      scene.setState({ terrain: { ...terrain, place: null, ground: withForest(ground, shown) } });
    else if (!layers.forest) stop();
    else if (!isMade && making !== ground.levels && isLookSettled(state) && isTownSettled(state))
      void load(state, ground);
  };

  const unsubscribe = scene.subscribe((state, previous) => {
    if (state.home !== previous.home) {
      stop();
      made = null;
      const items = isNearby(state.home, previous.home) ? state.forest.items : null;
      scene.setState({ forest: { status: 'loading', items } });
      return;
    }
    if (
      state.terrain !== previous.terrain ||
      state.buildings !== previous.buildings ||
      state.roads !== previous.roads ||
      state.strolling !== previous.strolling ||
      state.layers !== previous.layers
    )
      refresh(state);
  });
  const retry = () => {
    if (scene.getState().forest.status !== 'unavailable') return;
    made = null;
    refresh(scene.getState());
  };
  window.addEventListener('online', retry);
  refresh(scene.getState());
  return () => {
    unsubscribe();
    window.removeEventListener('online', retry);
    controller.abort();
  };
}
