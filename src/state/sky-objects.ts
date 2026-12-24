import { loadCatalog } from '../data/catalog.ts';
import { loadComets } from '../data/comets.ts';
import type { Loadable, SceneStore } from './scene.ts';

/** 载入天体目录与彗星；失败时各自标记，其余功能照常。 */
export function runSkyObjects(scene: SceneStore) {
  let active = true;
  const load = async <T>(key: 'catalog' | 'comets', request: Promise<T[]>) => {
    const settle = (value: Loadable<T[]>) => active && scene.setState({ [key]: value });
    try {
      settle({ status: 'ready', items: await request });
    } catch (error) {
      console.warn(`${key === 'catalog' ? '天体目录' : '彗星根数'}未能载入`, error);
      settle({ status: 'unavailable', items: [] });
    }
  };
  void load('catalog', loadCatalog());
  void load('comets', loadComets());
  return () => {
    active = false;
  };
}
