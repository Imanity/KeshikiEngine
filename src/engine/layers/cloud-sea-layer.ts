import { CustomBlending, LessEqualDepth, OneFactor, SrcAlphaFactor } from 'three';
import { isAboveSlab } from '../../core/photometry/clouds.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import { createFullscreenMesh } from '../fullscreen.ts';
import air from '../shaders/air.glsl?raw';
import cloudSea from '../shaders/cloud-sea.frag.glsl?raw';
import daylight from '../shaders/daylight.glsl?raw';
import terrain from '../shaders/terrain.glsl?raw';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import type { GroundLayer } from './ground-layer.ts';
import { TERRAIN_DEFINES } from './terrain-uniforms.ts';

/** 机位高出低云时，天际线以上的云海；天际线以下的由地面与建筑的着色器计算，山才能半露出来 */
export class CloudSeaLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object;

  constructor(shared: SkyUniforms, terrainUniforms: GroundLayer['terrain']) {
    this.object = createFullscreenMesh({
      // 放在最远处，已画上地面的像素便不必再算
      defines: { ...TERRAIN_DEFINES, DEPTH: '1.0' },
      depthTest: true,
      depthFunc: LessEqualDepth,
      fragmentShader: [GLSL.clouds, GLSL.view, terrain, daylight, air, cloudSea].join('\n'),
      uniforms: { ...shared, ...terrainUniforms },
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: SrcAlphaFactor,
      transparent: true,
    });
    this.object.renderOrder = RENDER_ORDER.cloudSea;
  }

  update({ sky: { clouds } }: FrameState) {
    this.object.visible = isAboveSlab(clouds?.slab ?? null);
    return false;
  }

  dispose() {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
