import { type GroundLevel, isWithin } from '../core/terrain/ground-levels.ts';
import { Lookout, loadTerrain } from '../data/terrain.ts';
import {
  type Ground,
  isSkylineCurrent,
  type Place,
  plainTerrain,
  reportDownload,
  type SceneStore,
  type TerrainState,
} from './scene.ts';

/** 下载在进度中所占的比例，其余为计算天际线等；瓦片已有留存时大半时间在计算 */
const DOWNLOAD_SHARE = 0.7;

/** 由 home 载入四周地形，机位、高度或光路变化时重算天际线，返回停止函数。 */
export function runTerrain(scene: SceneStore) {
  let controller = new AbortController();
  /** 正在重算天际线 */
  let looking = false;
  /** 供重算的地形，以及它是由哪一份送去的 */
  let lookout: { over: Lookout; surface: GroundLevel[] } | null = null;

  const openLookout = ({ surface, forest }: Pick<Ground, 'surface' | 'forest'>) => ({
    over: new Lookout(
      surface.map(({ normals: _, sky: __, ...heights }) => heights),
      forest && { site: forest.site, trees: forest.trees },
    ),
    surface,
  });

  const replaceLookout = (next: typeof lookout) => {
    lookout?.over.dispose();
    lookout = next;
  };

  /** 站在此刻的机位望一眼 */
  const lookFrom = async ({ over }: NonNullable<typeof lookout>) => {
    const { place, outlook, strolling } = scene.getState();
    // 走开几步，影像只差几块远处的，停下来再补
    const glance = await over.look(place, outlook, !strolling);
    return glance && { place, outlook, ...glance };
  };

  const load = async (home: Place) => {
    controller.abort();
    controller = new AbortController();
    const { signal } = controller;
    const { outlook } = scene.getState();
    const report = (fraction: number) =>
      reportDownload(scene, 'terrain', DOWNLOAD_SHARE * fraction);
    report(0);
    try {
      const request = { ...home, marginM: 0, outlook };
      const { levels, imagery, ...terrain } = await loadTerrain(request, signal, report);
      if (signal.aborted) return;
      const bareTerrain = { levels, surface: levels, forest: null };
      const show = (terrain: Omit<TerrainState, 'status' | 'ground'>) =>
        scene.setState({
          terrain: {
            ...terrain,
            status: 'ready',
            ground: { ...bareTerrain, imagery, bare: false },
          },
        });
      // 是否停下按同一个对象判断，而 Worker 传回的是副本
      const surveyed = { ...terrain, place: home, outlook };
      if (scene.getState().place === home) show(surveyed);
      else {
        // 其间又走开了几步，先在新的地形上望一眼，再一起换上，画面才不会跳回去
        const next = openLookout(bareTerrain);
        const glance = await lookFrom(next);
        if (signal.aborted || !glance) return next.over.dispose();
        replaceLookout(next);
        const { imagery: _, ...seen } = glance;
        show({ ...surveyed, ...seen });
      }
    } catch (error) {
      if (signal.aborted) return;
      console.warn('地形载入失败，退回平地', error);
      scene.setState({ terrain: plainTerrain('unavailable', outlook) });
    }
    if (!signal.aborted) reportDownload(scene, 'terrain', null);
  };

  /** 行走与拖动高度时一次接一次地重算，每次都用最新的 */
  const look = async () => {
    const { place, terrain, outlook } = scene.getState();
    const { ground } = terrain;
    if (looking) return;
    if (!ground) return scene.setState({ terrain: { ...terrain, outlook } });
    // 新的地形还没有到，现有的又够不着这个机位；到了再看
    if (!isWithin(ground.levels, place)) return;
    looking = true;
    try {
      if (lookout?.surface !== ground.surface) replaceLookout(openLookout(ground));
      const glance = lookout && (await lookFrom(lookout));
      const state = scene.getState();
      // 其间可能换上了另一份地形，去掉了楼高，或种上了树
      if (glance && state.terrain.ground?.surface === ground.surface) {
        const { imagery, ...seen } = glance;
        // 换影像较慢，停下来再换
        const isFinal = imagery && state.place === seen.place && state.outlook === seen.outlook;
        scene.setState({
          terrain: { ...state.terrain, ...seen, ground: isFinal ? { ...ground, imagery } : ground },
        });
      }
    } catch (error) {
      console.warn('天际线未能重算，保持原来的机位、高度与光路', error);
      replaceLookout(null);
      const { terrain, place } = scene.getState();
      scene.setState({ outlook: terrain.outlook, place: terrain.place ?? place });
    } finally {
      looking = false;
    }
    if (!isSkylineCurrent(scene.getState())) void look();
  };

  void load(scene.getState().home);
  const unsubscribe = scene.subscribe((state, previous) => {
    if (state.home !== previous.home) void load(state.home);
    if (!isSkylineCurrent(state)) void look();
  });
  const retry = () => {
    const { home, terrain } = scene.getState();
    if (terrain.status !== 'unavailable') return;
    scene.setState({ terrain: { ...terrain, status: 'loading' } });
    void load(home);
  };
  window.addEventListener('online', retry);
  return () => {
    unsubscribe();
    window.removeEventListener('online', retry);
    controller.abort();
    replaceLookout(null);
  };
}
