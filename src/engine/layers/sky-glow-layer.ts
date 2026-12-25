import { CustomBlending, OneFactor } from 'three';
import { memoizeLast } from '../../core/memoize.ts';
import { glowRises } from '../../core/photometry/clouds.ts';
import type { Skyglow } from '../../core/photometry/light-pollution.ts';
import type { Table } from '../../core/photometry/table.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import { createFullscreenMesh } from '../fullscreen.ts';
import skyGlow from '../shaders/sky-glow.frag.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import { emptyTable, tableTexture } from './map-texture.ts';

/** 低云被照亮的亮度另存一份在第四通道，供地面使用：那里已没有多余的纹理 */
function withLowGlow({ width, height, data }: Table, overcast: Table) {
  const merged = data.slice();
  for (let i = 0; i < merged.length; i += 4) merged[i + 3] = overcast.data[i];
  return { width, height, data: merged };
}

export const createTables = (skyglow: Skyglow | null, overcast: Table | null) => ({
  sky: skyglow
    ? tableTexture(overcast ? withLowGlow(skyglow.sky, overcast) : skyglow.sky)
    : emptyTable(),
  overcast: overcast ? tableTexture(overcast) : emptyTable(),
});

/** 天空自身的亮度：日光与月光散射、气辉、光污染。叠加在天体之上，因此白天自然看不到星星。 */
export class SkyGlowLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object;
  private readonly tables = memoizeLast(createTables);
  private current: ReturnType<typeof createTables> | null = null;

  constructor(private readonly shared: SkyUniforms) {
    this.object = createFullscreenMesh({
      fragmentShader: `${GLSL.view}\n${GLSL.skyBrightness}\n${skyGlow}`,
      uniforms: { ...shared },
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      transparent: true,
    });
    this.object.renderOrder = RENDER_ORDER.skyGlow;
  }

  update({ sky: { skyglow, clouds } }: FrameState) {
    const tables = this.tables(skyglow, skyglow && clouds && skyglow.overcast(glowRises(clouds)));
    if (tables !== this.current) {
      this.current = tables;
      this.disposeTables();
      this.shared.skyglow.value = tables.sky;
      this.shared.overcastGlow.value = tables.overcast;
    }
    return false;
  }

  private disposeTables() {
    this.shared.skyglow.value.dispose();
    this.shared.overcastGlow.value.dispose();
  }

  dispose() {
    this.disposeTables();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
