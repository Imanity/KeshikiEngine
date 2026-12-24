import {
  HalfFloatType,
  LinearFilter,
  OrthographicCamera,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { TRANSMITTANCE } from '../core/photometry/light-path.ts';
import { MULTIPLE_SCATTERING } from '../core/photometry/scattering.ts';
import type { LightSource, SkyConditions } from '../core/photometry/sky-brightness.ts';
import { magnitudeToIlluminance } from '../core/photometry/units.ts';
import { createFullscreenMesh } from './fullscreen.ts';
import { tableTexture } from './layers/map-texture.ts';
import skyView from './shaders/sky-view.frag.glsl?raw';
import { GLSL, SKY_VIEW_SIZE, type SkyUniforms } from './sky-uniforms.ts';

const [WIDTH, HEIGHT] = SKY_VIEW_SIZE;

/**
 * 日光与月光各半幅的散射查找表。积分在低分辨率下完成，图层只需取值，
 * 因此画面分辨率再高也不增加积分开销。
 */
export class SkyView {
  private readonly target = new WebGLRenderTarget(2 * WIDTH, HEIGHT, {
    count: 2,
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  });
  private readonly tables = [tableTexture(TRANSMITTANCE), tableTexture(MULTIPLE_SCATTERING)];
  private readonly camera = new OrthographicCamera();
  private readonly pass;

  constructor(shared: SkyUniforms) {
    this.target.scissorTest = true;
    [shared.transmittanceTable.value, shared.multipleTable.value] = this.tables;
    this.pass = createFullscreenMesh({
      fragmentShader: `${GLSL.scattering}\n${skyView}`,
      uniforms: {
        transmittanceTable: shared.transmittanceTable,
        multipleTable: shared.multipleTable,
        aerosolScale: { value: 1 },
        altitude: { value: 0 },
        sinSource: { value: 0 },
        strength: { value: 0 },
      },
    });
    [shared.scatteredSmooth.value, shared.scatteredAerosol.value] = this.target.textures;
  }

  render(
    renderer: WebGLRenderer,
    { sun, moon, elevationM, aerosolScale }: SkyConditions,
    exposure: number,
  ) {
    this.pass.material.uniforms.altitude.value = elevationM / 1000;
    this.pass.material.uniforms.aerosolScale.value = aerosolScale;
    [sun, moon].forEach((source, side) => {
      const half = [side * WIDTH, 0, WIDTH, HEIGHT] as const;
      this.target.viewport.set(...half);
      // 清屏不受视口限制，会清掉另外半幅
      this.target.scissor.set(...half);
      this.renderSource(renderer, source, exposure);
    });
  }

  private renderSource(
    renderer: WebGLRenderer,
    { direction, magnitude }: LightSource,
    exposure: number,
  ) {
    const { uniforms } = this.pass.material;
    uniforms.sinSource.value = direction[2];
    uniforms.strength.value = magnitudeToIlluminance(magnitude) * exposure;
    renderer.setRenderTarget(this.target);
    renderer.render(this.pass, this.camera);
  }

  dispose() {
    this.target.dispose();
    for (const table of this.tables) table.dispose();
    this.pass.geometry.dispose();
    this.pass.material.dispose();
  }
}
