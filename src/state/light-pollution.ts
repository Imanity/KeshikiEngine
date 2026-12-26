import { memoizeLast } from '../core/memoize.ts';
import { EARTH } from '../core/photometry/light-path.ts';
import { buildSkyglow, fromSqm, REACH_KM } from '../core/photometry/light-pollution.ts';
import type { Atlas } from '../core/photometry/pollution-atlas.ts';
import { loadAtlas } from '../data/light-pollution.ts';
import { isNearby, type Place, type SceneState, type SceneStore } from './scene.ts';

/** 图集在机位处低于此值（cd/m²，约合 0.03 等）时，方向分布没有意义，手动指定的亮度按各处均匀处理 */
const NEGLIGIBLE = 5e-6;

const combine = memoizeLast(
  (atlas: Atlas | null, place: Place, sqm: number | null): Atlas | null => {
    if (sqm === null) return atlas;
    const [measured, estimated] = [fromSqm(sqm), atlas?.(place) ?? 0];
    if (!atlas || estimated < NEGLIGIBLE) return () => measured;
    // 保留图集给出的方向，只按实测调整亮度
    return (point) => (atlas(point) * measured) / estimated;
  },
);

/** 各地的人工天顶亮度，已计入手动指定的值；没有数据时为 null。 */
export const artificialSky = ({
  atlas,
  home,
  skyQuality,
}: Pick<SceneState, 'atlas' | 'home' | 'skyQuality'>) => combine(atlas.items, home, skyQuality);

const buildAt = memoizeLast((atlas: Atlas, place: Place, elevationM: number) =>
  buildSkyglow(atlas, { ...place, elevationM }),
);

/** 各方向的人工光；不计光污染或没有数据时为 null。 */
export function skyglowOf(state: SceneState) {
  const atlas = state.layers.lightPollution && artificialSky(state);
  // 图集一格约 1 km，走开几步不必重新计算
  const { home, terrain } = state;
  const elevationM = terrain.ground?.levels[0].groundElevationM ?? terrain.elevationM;
  return atlas ? buildAt(atlas, home, elevationM) : null;
}

/** 由 home 载入四周的光污染，返回停止函数。 */
export function runLightPollution(scene: SceneStore) {
  let active = true;
  const load = async (place: Place, previous: Place) => {
    const isCurrent = () => active && scene.getState().home === place;
    // 图集远大于移动的距离，附近的读数也仍可参考
    if (isNearby(place, previous))
      scene.setState(({ atlas }) => ({ atlas: { ...atlas, status: 'loading' } }));
    else scene.setState({ atlas: { status: 'loading', items: null }, skyQuality: null });
    try {
      const items = await loadAtlas(place, REACH_KM / EARTH);
      if (isCurrent()) scene.setState({ atlas: { status: 'ready', items } });
    } catch (error) {
      console.warn('光污染图集未能载入', error);
      if (isCurrent()) scene.setState({ atlas: { status: 'unavailable', items: null } });
    }
  };
  const { home } = scene.getState();
  void load(home, home);
  const unsubscribe = scene.subscribe(({ home }, previous) => {
    if (home !== previous.home) void load(home, previous.home);
  });
  return () => {
    active = false;
    unsubscribe();
  };
}
