import type { RoadLevel } from '../core/roads/road-map.ts';
import { loadRoads } from '../data/roads.ts';
import { isNearby, type Place, reportDownload, type SceneState, type SceneStore } from './scene.ts';

/** 由 home 载入四周的道路，随建筑一同显示；返回停止函数。 */
export function runRoads(scene: SceneStore) {
  let controller = new AbortController();
  /** 现有的属于哪里 */
  let made: Place | null = null;

  const load = async ({ home, layers }: SceneState) => {
    if (!layers.buildings || home === made) return;
    controller.abort();
    controller = new AbortController();
    const { signal } = controller;
    const report = (fraction: number) => reportDownload(scene, 'roads', fraction);
    const finish = (roads: { status: 'ready' | 'unavailable'; items: RoadLevel[] | null }) => {
      if (signal.aborted) return;
      made = roads.status === 'ready' ? home : null;
      scene.setState({ roads });
      reportDownload(scene, 'roads', null);
    };
    report(0);
    try {
      finish({ status: 'ready', items: await loadRoads(home, signal, report) });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('道路未能载入', error);
      finish({ status: 'unavailable', items: null });
    }
  };

  void load(scene.getState());
  const unsubscribe = scene.subscribe((state, previous) => {
    const moved = state.home !== previous.home;
    if (moved)
      scene.setState(({ roads }) => ({
        roads: {
          status: 'loading',
          items: isNearby(state.home, previous.home) ? roads.items : null,
        },
      }));
    if (moved || state.layers.buildings !== previous.layers.buildings) void load(state);
  });
  const retry = () => {
    const state = scene.getState();
    if (state.roads.status === 'unavailable') void load(state);
  };
  window.addEventListener('online', retry);
  return () => {
    unsubscribe();
    window.removeEventListener('online', retry);
    controller.abort();
  };
}
