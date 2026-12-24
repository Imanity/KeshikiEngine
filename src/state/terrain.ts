import { loadTerrain } from '../data/terrain.ts';
import { type Place, reportDownload, type SceneStore } from './scene.ts';

/** 下载在进度中所占的比例，其余为计算天际线等；瓦片已有留存时大半时间在计算 */
const DOWNLOAD_SHARE = 0.7;

/** 机位变化时载入四周地形，返回停止函数。 */
export function runTerrain(scene: SceneStore) {
  let controller = new AbortController();

  const load = async (place: Place) => {
    controller.abort();
    controller = new AbortController();
    const { signal } = controller;
    const report = (fraction: number) =>
      reportDownload(scene, 'terrain', DOWNLOAD_SHARE * fraction);
    report(0);
    try {
      const request = { ...place, marginM: 0 };
      const { levels, imagery, ...terrain } = await loadTerrain(request, signal, report);
      if (!signal.aborted)
        scene.setState({
          terrain: { status: 'ready', ground: { levels, imagery }, ...terrain },
        });
    } catch (error) {
      if (signal.aborted) return;
      console.warn('地形载入失败，退回平地', error);
      scene.setState({
        terrain: {
          status: 'unavailable',
          elevationM: 0,
          skyline: null,
          ground: null,
          raisedPeaks: null,
        },
      });
    }
    if (!signal.aborted) reportDownload(scene, 'terrain', null);
  };

  void load(scene.getState().place);
  const unsubscribe = scene.subscribe((state, previous) => {
    if (state.place !== previous.place) void load(state.place);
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
