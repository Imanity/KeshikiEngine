import { mayHaveModels } from '../core/buildings/model-tiles.ts';
import { loadBuildings, type Town } from '../data/buildings.ts';
import { savesData } from './saves-data.ts';
import {
  isLookSettled,
  isNearby,
  type Place,
  reportDownload,
  type SceneState,
  type SceneStore,
  type TerrainState,
} from './scene.ts';

/** 一份建筑的依据：从哪里、多高处望去，立在怎样的地形上，是否换上实测的模型 */
interface Basis extends Pick<SceneState, 'place' | 'outlook'> {
  ground: SceneState['terrain']['ground'];
  detailed: boolean;
}

/** 是否换上实测的城市模型；流量紧张时不下载 */
export const wantsModels = ({ layers }: Pick<SceneState, 'layers'>, place: Place) =>
  layers.models && mayHaveModels(place) && !savesData();

/** 换影像、种上树都不影响建筑；挪动几步则要重算它们的轮廓 */
const isSame = (a: Basis | null, b: Basis | null) =>
  a?.ground?.levels === b?.ground?.levels &&
  a?.place === b?.place &&
  a?.outlook === b?.outlook &&
  a?.detailed === b?.detailed;

/** 需要怎样的建筑；没有地形或关闭了建筑时为 null */
const wantedBasis = (state: SceneState): Basis | null => {
  const { place, outlook, terrain, layers } = state;
  return layers.buildings && terrain.status === 'ready' && terrain.ground
    ? { place, outlook, ground: terrain.ground, detailed: wantsModels(state, place) }
    : null;
};

/** 地形就绪后载入四周的建筑：楼脚的高度取自地形，地形又要按建筑修正。返回停止函数。 */
export function runBuildings(scene: SceneStore) {
  let controller = new AbortController();
  /** 现有的，与正在载入的建筑；其中的地形已去掉混入的楼高 */
  let made: Basis | null = null;
  let making: Basis | null = null;

  const stop = () => {
    controller.abort();
    making = null;
    reportDownload(scene, 'buildings', null);
    reportDownload(scene, 'models', null);
  };

  /** 换上修正过的地形；其中的天际线是站在 seen 处望出去的 */
  const settle = (
    { lowered }: Town,
    basis: Basis,
    seen: Pick<TerrainState, 'place' | 'outlook'>,
  ) => {
    const { terrain } = scene.getState();
    if (!lowered || !terrain.ground) return;
    const levels = terrain.ground.levels.map((level, i) => ({ ...level, ...lowered.levels[i] }));
    basis.ground = { ...terrain.ground, levels, surface: levels, forest: null, bare: true };
    const { elevationM, skyline } = lowered;
    const { ground } = basis;
    scene.setState({ terrain: { ...terrain, ...seen, elevationM, skyline, ground } });
  };

  const load = async (state: SceneState) => {
    const basis = wantedBasis(state);
    if (basis && isSame(basis, making)) return;
    stop();
    // 关闭后再打开，地形没有变时原来的仍可用
    if (!basis?.ground || isSame(basis, made)) return;
    making = basis;
    controller = new AbortController();
    const { signal } = controller;
    const show = ({ buildings }: Town) => {
      made = { ...basis, detailed: buildings.modelled > 0 };
      scene.setState({ buildings: { status: 'ready', items: buildings } });
    };
    /** 暂不换上的 */
    let held: Town | null = null;
    /** 只有地标的精细模型的一份 */
    let partial: Town['buildings'] | null = null;
    const onTown = (town: Town) => {
      // 其间若走开了或换了高度，停下来以后会重新载入
      if (signal.aborted || scene.getState().terrain.ground?.levels !== basis.ground?.levels)
        return;
      if (town.partial) {
        partial = town.buildings;
        if (!scene.getState().buildings.items)
          scene.setState({ buildings: { status: 'loading', items: partial } });
        return;
      }
      reportDownload(scene, 'buildings', null);
      settle(town, basis, { place: state.place, outlook: state.terrain.outlook });
      const { items } = scene.getState().buildings;
      // 在附近移动时，原来的模型仍在画面中：等新的模型就绪再换，免得外观来回变化
      held = basis.detailed && items?.modelled && !town.buildings.modelled ? town : null;
      if (!held) show(town);
    };
    reportDownload(scene, 'buildings', 0);
    try {
      const levels = basis.ground.levels.map(({ normals: _, sky: __, ...level }) => level);
      const footing = { levels, bare: basis.ground.bare, outlook: state.terrain.outlook };
      const { detailed } = basis;
      await loadBuildings({ ...state.place, footing, marginM: 0, detailed }, signal, {
        onTown,
        onProgress: (stage, fraction) => reportDownload(scene, stage, fraction),
      });
      if (held) show(held);
    } catch (error) {
      if (signal.aborted) return;
      console.warn('建筑未能载入', error);
      scene.setState({ buildings: { status: 'unavailable', items: partial } });
    }
    if (!signal.aborted) stop();
  };

  void load(scene.getState());
  const unsubscribe = scene.subscribe((state, previous) => {
    if (state.place !== previous.place && !state.strolling)
      scene.setState(({ buildings }) => ({
        buildings: {
          status: 'loading',
          items: isNearby(state.place, previous.place) ? buildings.items : null,
        },
      }));
    if (!isLookSettled(state)) return;
    if (!isLookSettled(previous) || !isSame(wantedBasis(state), wantedBasis(previous)))
      void load(state);
  });
  const retry = () => {
    const state = scene.getState();
    if (state.buildings.status === 'unavailable') void load(state);
  };
  window.addEventListener('online', retry);
  return () => {
    unsubscribe();
    window.removeEventListener('online', retry);
    controller.abort();
  };
}
