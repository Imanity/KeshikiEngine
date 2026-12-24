import { Color, Matrix3 } from 'three';
import { ECLIPTIC } from '../../core/astro/ecliptic.ts';
import type { GridId } from '../../state/scene.ts';
import type { FrameState, SkyLayer } from '../frame.ts';
import { createFullscreenMesh } from '../fullscreen.ts';
import { GRID_TINTS, gridSpacing } from '../grid.ts';
import grid from '../shaders/grid.frag.glsl?raw';
import { GLSL, type SkyUniforms, setRows } from '../sky-uniforms.ts';

/** 地平、赤道或黄道坐标网格。逐像素反投影，任何视场下线宽都恒定。 */
export class GridLayer implements SkyLayer {
  readonly pass = 'overlay';
  readonly object;

  constructor(
    private readonly id: GridId,
    shared: SkyUniforms,
  ) {
    const fromEquatorial = new Matrix3();
    if (id === 'eclipticGrid') setRows(fromEquatorial, ECLIPTIC);
    this.object = createFullscreenMesh({
      fragmentShader: `${GLSL.view}\n${GLSL.atmosphere}\n${grid}`,
      transparent: true,
      uniforms: {
        ...shared,
        spacing: { value: 1 },
        horizontal: { value: id === 'horizontalGrid' },
        fromEquatorial: { value: fromEquatorial },
        tint: { value: new Color(...GRID_TINTS[id].map((value) => value / 255)) },
      },
    });
  }

  update({ view, layers }: FrameState) {
    this.object.visible = layers[this.id];
    this.object.material.uniforms.spacing.value = gridSpacing(view.fov);
    return false;
  }

  dispose() {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
