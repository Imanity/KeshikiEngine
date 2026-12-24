import type { LevelHeights } from '../core/terrain/ground-levels.ts';
import { loadTerrain, lookAgain } from '../data/terrain.ts';
import {
  isLookSettled,
  type Place,
  plainTerrain,
  reportDownload,
  type SceneStore,
} from './scene.ts';

/** 下载在进度中所占的比例，其余为计算天际线等；瓦片已有留存时大半时间在计算 */
const DOWNLOAD_SHARE = 0.7;

/** 机位变化时载入四周地形，高度或光路变化时重算天际线，返回停止函数。 */
export function runTerrain(scene: SceneStore) {
  let controller = new AbortController();
  /** 正在重算天际线 */
  let looking = false;

  const load = async (place: Place) => {
    controller.abort();
    controller = new AbortController();
    const { signal } = controller;
    const { outlook } = scene.getState();
    const report = (fraction: number) =>
      reportDownload(scene, 'terrain', DOWNLOAD_SHARE * fraction);
    report(0);
    try {
      const request = { ...place, marginM: 0, outlook };
      const { levels, imagery, ...terrain } = await loadTerrain(request, signal, report);
      if (!signal.aborted)
        scene.setState({
          terrain: {
            ...terrain,
            status: 'ready',
            // Worker 传回的是副本，而是否停下按同一个对象判断
            outlook,
            ground: { levels, imagery, bare: false },
          },
        });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('地形载入失败，退回平地', error);
      scene.setState({ terrain: plainTerrain('unavailable', outlook) });
    }
    if (!signal.aborted) reportDownload(scene, 'terrain', null);
  };

  /** 拖动高度时一次接一次地重算，每次都用最新的 */
  const look = async () => {
    const { place, terrain, outlook } = scene.getState();
    const { ground, status } = terrain;
    // 附近的新地形还没有到，现有的不属于这个机位；到了再看
    if (looking || (ground && status === 'loading')) return;
    if (!ground) return scene.setState({ terrain: { ...terrain, outlook } });
    looking = true;
    const { signal } = controller;
    try {
      const levels = ground.levels.map(({ normals: _, sky: __, ...level }): LevelHeights => level);
      const { skyline, imagery } = await lookAgain(place, levels, outlook, signal);
      const state = scene.getState();
      // 其间可能换上了去掉楼高的地形
      if (state.terrain.ground === ground)
        scene.setState({
          terrain: {
            ...state.terrain,
            outlook,
            skyline,
            // 换影像较慢，停下来再换
            ground: { ...ground, imagery: state.outlook === outlook ? imagery : ground.imagery },
          },
        });
    } catch (error) {
      if (!signal.aborted) {
        console.warn('天际线未能重算，保持原来的高度与光路', error);
        scene.setState({ outlook: scene.getState().terrain.outlook });
      }
    } finally {
      looking = false;
    }
    if (!isLookSettled(scene.getState())) void look();
  };

  void load(scene.getState().place);
  const unsubscribe = scene.subscribe((state, previous) => {
    if (state.place !== previous.place) void load(state.place);
    else if (!isLookSettled(state)) void look();
  });
  const retry = () => {
    const { place, terrain } = scene.getState();
    if (terrain.status !== 'unavailable') return;
    scene.setState({ terrain: { ...terrain, status: 'loading' } });
    void load(place);
  };
  window.addEventListener('online', retry);
  return () => {
    unsubscribe();
    window.removeEventListener('online', retry);
    controller.abort();
  };
}
