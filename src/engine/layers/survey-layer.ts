import { nestAncestor, order2nside, pix2VecNest, queryDiscInclusiveNest } from 'healpix-ts';
import { Group, type Texture } from 'three';
import { dot, RAD } from '../../core/math/vec3.ts';
import type { ViewFrame } from '../../core/optics/projection.ts';
import { DSS_MAX_LUMINANCE } from '../../core/photometry/dss.ts';
import { fetchTile, type Survey, TILE_SIZE } from '../../data/hips.ts';
import type { SceneState } from '../../state/scene.ts';
import { type FrameState, type SkyLayer, visibleSky } from '../frame.ts';
import type { SkyUniforms } from '../sky-uniforms.ts';
import { TileCache } from '../tile-cache.ts';
import { loadMapTexture, placeholder } from './map-texture.ts';
import { SurveyTile } from './survey-tile.ts';

const CONCURRENCY = 12;
const CAPACITY = 240;
/** 先加载低若干级的祖先，铺满画面后再补细节 */
const FALLBACK_LEVELS = 3;
/** 视场从 FADE_START 缩小到 FADE_END 时，影像逐渐显现；更宽时星点与银河底图已足够 */
const FADE_START = 20 * RAD;
const FADE_END = 8 * RAD;
/** 显示值低于此数时肉眼不可见，不必下载 */
const VISIBLE = 0.004;

/** 巡天影像的不透明度，0–1 */
export const surveyWeight = (fov: number) =>
  Math.min(1, Math.max(0, (FADE_START - fov) / (FADE_START - FADE_END)));

interface TileId {
  key: string;
  order: number;
  pixel: number;
}

const tileId = (order: number, pixel: number): TileId => ({
  key: `${order}/${pixel}`,
  order,
  pixel,
});

/** 瓦片像素与屏幕像素最接近的级别。底片的分辨率约 2″，取更细的级别只会成倍增加下载量。 */
export function chooseOrder({ pixelAngle }: ViewFrame, { minOrder, maxOrder }: Survey) {
  const orderZeroPixel = Math.sqrt(Math.PI / 3) / TILE_SIZE;
  const order = Math.round(Math.log2(orderZeroPixel / pixelAngle));
  return Math.min(maxOrder, Math.max(minOrder, order));
}

/** 天区覆盖的瓦片，离中心近的在前。 */
function tilesWithin({ center, radius }: ReturnType<typeof visibleSky>, order: number): TileId[] {
  const nside = order2nside(order);
  const pixels: number[] = [];
  queryDiscInclusiveNest(nside, center, radius, (p) => pixels.push(p));
  return pixels
    .map((pixel) => ({
      id: tileId(order, pixel),
      closeness: dot(pix2VecNest(nside, pixel), center),
    }))
    .sort((a, b) => b.closeness - a.closeness)
    .map(({ id }) => id);
}

export class SurveyLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object = new Group();
  private readonly corrections = {
    plate: { value: placeholder([0, 0, 0]) as Texture },
    resolvedShare: { value: placeholder([0, 0, 0]) as Texture },
  };
  private readonly tiles: TileCache<SurveyTile>;
  private corrected = false;

  constructor(
    private readonly survey: Survey,
    private readonly invalidate: () => void,
    private readonly report: (progress: SceneState['survey']) => void,
    private readonly shared: SkyUniforms,
  ) {
    this.tiles = new TileCache({
      concurrency: CONCURRENCY,
      capacity: CAPACITY,
      load: async (key, signal) => {
        const [order, pixel] = key.split('/').map(Number);
        const image = await fetchTile(survey, order, pixel, signal);
        return new SurveyTile(order, pixel, image, { ...shared, ...this.corrections });
      },
      dispose: (tile) => tile.dispose(),
      onChange: invalidate,
    });
  }

  /** 广角下用不到，首次显示影像时才载入 */
  private async loadCorrections() {
    if (this.corrected) return;
    this.corrected = true;
    const { plate, resolvedShare } = this.corrections;
    try {
      [plate.value, resolvedShare.value] = await Promise.all([
        loadMapTexture('dss-plate.jpg'),
        loadMapTexture('dss-resolved.jpg'),
      ]);
      this.invalidate();
    } catch (error) {
      console.warn('底片底色数据加载失败，影像可能出现拼板色差', error);
    }
  }

  update({ view, destination, celestial, exposure, layers, now }: FrameState) {
    const weight = surveyWeight(view.fov);
    const visibleAt = (exposed: ViewFrame) =>
      layers.survey && surveyWeight(exposed.fov) > 0 && exposure * DSS_MAX_LUMINANCE > VISIBLE;
    const tilesOf = (seen: ViewFrame) =>
      tilesWithin(visibleSky(seen, celestial), chooseOrder(seen, this.survey));

    // 飞行途中画面一闪而过，只为目的地下载
    const goal = destination ?? view;
    const wanted = visibleAt(goal) ? tilesOf(goal) : [];
    if (wanted.length > 0) void this.loadCorrections();
    const keys = new Set([...this.ancestors(wanted), ...wanted].map(({ key }) => key));
    const pending = this.tiles.request([...keys]);
    this.report({ wanted: keys.size, pending, stalled: this.tiles.failing });

    this.object.clear();
    this.object.visible = visibleAt(view);
    this.shared.resolvedNebulae.value = 0;
    if (!this.object.visible) return false;
    let animating = false;
    const visible = destination ? tilesOf(view) : wanted;
    const covered = visible.filter((tile) => this.closestLoaded(tile)).length;
    this.shared.resolvedNebulae.value = (weight * covered) / visible.length;
    for (const key of this.drawable(visible)) {
      const tile = this.tiles.use(key);
      if (!tile) continue;
      animating = tile.update(now, weight) || animating;
      this.object.add(tile.mesh);
    }
    return animating;
  }

  private ancestors(tiles: TileId[]) {
    const order = tiles[0]?.order ?? 0;
    const levels = Math.min(FALLBACK_LEVELS, order - this.survey.minOrder);
    const pixels = new Set(tiles.map(({ pixel }) => nestAncestor(pixel, levels)));
    return [...pixels].map((pixel) => tileId(order - levels, pixel));
  }

  /** 从上 startLevel 级起，最近的已加载祖先；0 级为瓦片自身。 */
  private closestLoaded({ order, pixel }: TileId, startLevel = 0) {
    for (let levels = startLevel; levels <= order; levels++) {
      const { key } = tileId(order - levels, nestAncestor(pixel, levels));
      if (this.tiles.has(key)) return key;
    }
    return undefined;
  }

  /** 每块可见瓦片自身，外加最近的已加载祖先：祖先既是占位，也填补相邻瓦片间的舍入缝隙。 */
  private drawable(visible: TileId[]) {
    const keys = visible.flatMap((tile) => [this.closestLoaded(tile), this.closestLoaded(tile, 1)]);
    return new Set(keys.filter((key) => key !== undefined));
  }

  dispose() {
    this.tiles.dispose();
    for (const { value } of Object.values(this.corrections)) value.dispose();
  }
}
