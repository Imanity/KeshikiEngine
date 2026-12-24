import { WebGLRenderer } from 'three';
import { afterAll, expect, it, vi } from 'vitest';
import { IMAGERY_TILE_SIZE, type ImageryTile } from '../../core/terrain/imagery-tiles.ts';
import { loadImagery } from '../../data/ground-imagery.ts';
import { createImageryUniforms, ImageryAtlas } from './ground-imagery.ts';

vi.mock('../../data/ground-imagery.ts', () => ({
  loadImagery: vi.fn(() => new Promise(() => {})),
}));

const renderer = new WebGLRenderer({ canvas: new OffscreenCanvas(1, 1) });
afterAll(() => renderer.dispose());

const RED = [200, 0, 0, 255];
const GREEN = [0, 200, 0, 255];
const TILES: ImageryTile[] = [0, 1].map((x) => ({ zoom: 14, x, y: 0 }));
const site = { latitude: 0, longitude: 0 };
const listener = { invalidate() {}, report() {} };

/** 送达最近一次载入的一块纯色瓦片 */
function deliver(tile: ImageryTile, color: number[]) {
  const [, onTile] = vi.mocked(loadImagery).mock.lastCall ?? [];
  onTile?.(
    tile,
    new Uint8Array(IMAGERY_TILE_SIZE ** 2 * 4).map((_, i) => color[i % 4]),
  );
}

/** 上传到显卡后，某一层左下角的颜色 */
function uploaded({ imagery }: ReturnType<typeof createImageryUniforms>, layer: number) {
  if (!imagery.value) throw new Error('没有影像');
  renderer.initTexture(imagery.value);
  const { __webglTexture: texture } = renderer.properties.get(imagery.value) as {
    __webglTexture: WebGLTexture;
  };
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, layer);
  const pixel = new Uint8Array(4);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  gl.deleteFramebuffer(framebuffer);
  renderer.resetState();
  return [...pixel];
}

it('首次绘制之前又有瓦片到达时，沿用的瓦片也传到显卡', () => {
  const uniforms = createImageryUniforms();
  const wanted = { angle: 1, tiles: TILES };
  const former = new ImageryAtlas(uniforms, wanted, site, listener, null);
  deliver(TILES[0], RED);
  const atlas = new ImageryAtlas(uniforms, wanted, site, listener, former);
  former.dispose();
  deliver(TILES[1], GREEN);
  expect(uploaded(uniforms, 0)).toEqual(RED);
  expect(uploaded(uniforms, 1)).toEqual(GREEN);
  atlas.dispose();
});
