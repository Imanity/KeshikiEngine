import { loadCatalog } from '../data/catalog.ts';
import { loadComets } from '../data/comets.ts';
import { loadStations } from '../data/stations.ts';
import type { Loadable, SceneStore } from './scene.ts';

const TITLES = { catalog: '天体目录', comets: '彗星根数', stations: '空间站根数' };

/** 载入天体目录、彗星与空间站；失败时各自标记，其余功能照常。 */
export function runSkyObjects(scene: SceneStore) {
  let active = true;
  const load = async <T>(key: keyof typeof TITLES, request: Promise<T[]>) => {
    const settle = (value: Loadable<T[]>) => active && scene.setState({ [key]: value });
    try {
      settle({ status: 'ready', items: await request });
    } catch (error) {
      console.warn(`${TITLES[key]}未能载入`, error);
      settle({ status: 'unavailable', items: [] });
    }
  };
  void load('catalog', loadCatalog());
  void load('comets', loadComets());
  void load('stations', loadStations());
  return () => {
    active = false;
  };
}
