import {
  BackSide,
  BufferGeometry,
  Float32BufferAttribute,
  GLSL3,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  ShaderMaterial,
  Texture,
  Vector2,
} from 'three';
import { SHOWPIECES, type Showpiece, showpieceDirection } from '../../core/astro/showpieces.ts';
import { rotate } from '../../core/math/mat3.ts';
import { angleBetween } from '../../core/math/vec3.ts';
import { viewRadius } from '../../core/optics/projection.ts';
import { DSS_ZERO_POINT } from '../../core/photometry/dss.ts';
import { SHOWPIECE_MAP } from '../../core/photometry/luminance-map.ts';
import { loadImage } from '../../data/images.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import { gridIndices } from '../geometry.ts';
import fragmentShader from '../shaders/showpiece.frag.glsl?raw';
import vertexShader from '../shaders/survey.vert.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import { TileCache } from '../tile-cache.ts';

const SEGMENTS = 16;
const FADE_MS = 350;
/** 影像在画面上小于此尺寸时不值得下载，CSS 像素 */
const MIN_SIZE = 24;
/**
 * DSS 在零点的 6.4 倍处饱和。过渡区间须足够宽：两套影像的亮度最多相差约一倍，
 * 区间过窄会在交界处出现一圈暗环。
 */
const FADE = new Vector2(2 * DSS_ZERO_POINT, 8 * DSS_ZERO_POINT);

interface Tile {
  mesh: Mesh<BufferGeometry, ShaderMaterial>;
  texture: Texture;
  loadedAt: number;
}

function createGeometry(showpiece: Showpiece) {
  const grid = Array.from({ length: (SEGMENTS + 1) ** 2 }, (_, i) => [
    (i % (SEGMENTS + 1)) / SEGMENTS,
    Math.floor(i / (SEGMENTS + 1)) / SEGMENTS,
  ]);
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      grid.flatMap(([x, y]) => showpieceDirection(showpiece, x, y)),
      3,
    ),
  );
  geometry.setAttribute('uv', new Float32BufferAttribute(grid.flat(), 2));
  geometry.setIndex(gridIndices(SEGMENTS));
  return geometry;
}

/** 巡天影像过曝的天体改用动态范围更大的影像，只替换其中明亮的部分。 */
export class ShowpiecesLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object = new Group();
  private readonly tiles: TileCache<Tile>;

  constructor(shared: SkyUniforms, invalidate: () => void) {
    this.tiles = new TileCache({
      concurrency: 2,
      capacity: 6,
      load: async (id) => {
        const showpiece = SHOWPIECES.find((candidate) => candidate.id === id);
        if (!showpiece) throw new Error(`没有名为 ${id} 的影像`);
        const texture = new Texture(await loadImage(`showpieces/${id}.jpg`));
        texture.flipY = false;
        texture.minFilter = LinearMipmapLinearFilter;
        texture.anisotropy = 4;
        texture.needsUpdate = true;
        const material = new ShaderMaterial({
          glslVersion: GLSL3,
          defines: {
            FLOOR: SHOWPIECE_MAP.floor.toExponential(6),
            STRETCH: SHOWPIECE_MAP.stretch.toFixed(6),
          },
          vertexShader: `${GLSL.atmosphere}\n${vertexShader}`,
          fragmentShader: `${GLSL.skyMap}\n${fragmentShader}`,
          side: BackSide, // 影像左东右西，从天球内侧看顶点为顺时针
          uniforms: {
            ...shared,
            map: { value: texture },
            opacity: { value: 0 },
            fade: { value: FADE },
          },
          transparent: true,
          depthTest: false,
          depthWrite: false,
        });
        const mesh = new Mesh(createGeometry(showpiece), material);
        mesh.frustumCulled = false;
        mesh.renderOrder = RENDER_ORDER.showpieces;
        return { mesh, texture, loadedAt: performance.now() };
      },
      dispose: ({ mesh, texture }) => {
        texture.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      },
      onChange: invalidate,
    });
  }

  update({ view, celestial, layers, pixelRatio, now }: FrameState) {
    const wanted = SHOWPIECES.filter(
      ({ center, size }) =>
        layers.survey &&
        size > MIN_SIZE * pixelRatio * view.pixelAngle &&
        angleBetween(rotate(celestial, center), view.forward) < viewRadius(view) + size,
    ).map(({ id }) => id);
    this.tiles.request(wanted);

    this.object.clear();
    let animating = false;
    for (const id of wanted) {
      const tile = this.tiles.use(id);
      if (!tile) continue;
      const progress = Math.min(1, (now - tile.loadedAt) / FADE_MS);
      tile.mesh.material.uniforms.opacity.value = Math.max(0, progress);
      animating ||= progress < 1;
      this.object.add(tile.mesh);
    }
    return animating;
  }

  dispose() {
    this.tiles.dispose();
  }
}
