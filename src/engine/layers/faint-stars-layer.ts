import { order2nside, queryDiscInclusiveNest } from 'healpix-ts';
import { Group } from 'three';
import { STAR_TILE_ORDER } from '../../core/astro/star-tile.ts';
import { RAD } from '../../core/math/vec3.ts';
import { loadStarTile } from '../../data/stars.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer, visibleSky } from '../frame.ts';
import type { SkyUniforms } from '../sky-uniforms.ts';
import { TileCache } from '../tile-cache.ts';
import { createPoints, disposePoints, type Points, updatePoints } from './points-layer.ts';

/** 视场从 FADE_START 缩小到 FADE_END 时，9–11 等的恒星由抹匀的底图过渡为逐颗绘制 */
const FADE_START = 50 * RAD;
const FADE_END = 25 * RAD;
const FADE_MS = 600;

interface Tile {
  points: Points;
  loadedAt: number;
}

/** 9–11 等的恒星，按天区载入。肉眼看不见它们，因此只在相机模式下绘制。 */
export class FaintStarsLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object = new Group();
  private readonly tiles: TileCache<Tile>;

  constructor(
    private readonly shared: SkyUniforms,
    invalidate: () => void,
  ) {
    this.tiles = new TileCache({
      concurrency: 6,
      capacity: 48,
      load: async (key, signal) => ({
        points: createPoints(await loadStarTile(Number(key), signal), RENDER_ORDER.stars, shared),
        loadedAt: performance.now(),
      }),
      dispose: ({ points }) => disposePoints(points),
      onChange: invalidate,
    });
  }

  update(frame: FrameState) {
    const { view, celestial, layers, viewing, now } = frame;
    const zoomed = Math.min(1, Math.max(0, (FADE_START - view.fov) / (FADE_START - FADE_END)));
    const weight = layers.stars && viewing === 'camera' ? zoomed : 0;
    const wanted: string[] = [];
    if (weight > 0) {
      const { center, radius } = visibleSky(view, celestial);
      queryDiscInclusiveNest(order2nside(STAR_TILE_ORDER), center, radius, (pixel) =>
        wanted.push(String(pixel)),
      );
    }
    this.tiles.request(wanted);

    this.object.clear();
    let shown = 0;
    let animating = false;
    for (const key of wanted) {
      const tile = this.tiles.use(key);
      if (!tile) continue;
      const progress = Math.min(1, Math.max(0, (now - tile.loadedAt) / FADE_MS));
      shown += progress / wanted.length;
      animating ||= progress < 1;
      updatePoints(tile.points, weight * progress, frame);
      this.object.add(tile.points);
    }
    this.shared.resolvedStars.value = weight * shown;
    return animating;
  }

  dispose() {
    this.tiles.dispose();
  }
}
