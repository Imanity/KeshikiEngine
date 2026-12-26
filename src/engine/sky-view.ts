import {
  HalfFloatType,
  LinearFilter,
  OrthographicCamera,
  Vector2,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { Vec3 } from '../core/math/vec3.ts';
import { TRANSMITTANCE } from '../core/photometry/light-path.ts';
import { type MoonShadow, PROFILE_SIZE } from '../core/photometry/moon-shadow.ts';
import { multipleScattering } from '../core/photometry/scattering.ts';
import type { SkyConditions } from '../core/photometry/sky-brightness.ts';
import { magnitudeToIlluminance } from '../core/photometry/units.ts';
import { createFullscreenMesh } from './fullscreen.ts';
import { tableTexture } from './layers/map-texture.ts';
import skyView from './shaders/sky-view.frag.glsl?raw';
import { GLSL, SKY_VIEW_SIZE, type SkyUniforms } from './sky-uniforms.ts';

const [WIDTH, HEIGHT] = SKY_VIEW_SIZE;

/** 地平坐标系 → 以某一方向所在的方位为 y 轴 */
function facing([x, y]: Vec3) {
  const length = Math.hypot(x, y) || 1;
  const [sin, cos] = [x / length, y / length];
  return ([east, north, up]: Vec3): Vec3 => [
    cos * east - sin * north,
    sin * east + cos * north,
    up,
  ];
}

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
  private readonly transmittance = tableTexture(TRANSMITTANCE);
  private multipleTable = multipleScattering(0);
  private readonly multiple = tableTexture(this.multipleTable);
  private readonly camera = new OrthographicCamera();
  private readonly pass;

  constructor(shared: SkyUniforms) {
    this.target.scissorTest = true;
    shared.transmittanceTable.value = this.transmittance;
    shared.multipleTable.value = this.multiple;
    this.pass = createFullscreenMesh({
      fragmentShader: `${GLSL.scattering}\n${skyView}`,
      uniforms: {
        transmittanceTable: shared.transmittanceTable,
        multipleTable: shared.multipleTable,
        aerosolDimming: shared.aerosolDimming,
        aerosolScattering: shared.aerosolScattering,
        aerosolDiffusing: shared.aerosolDiffusing,
        altitude: { value: 0 },
        sinSource: { value: 0 },
        strength: { value: 0 },
        turn: { value: 1 },
        eclipsed: shared.eclipsed,
        moonOffset: { value: new Vector3() },
        sunAxis: { value: new Vector3() },
        moonDistance: { value: 1 },
        contactRange: { value: new Vector2(0, 1) },
        sunlightProfile: { value: new Array<number>(PROFILE_SIZE).fill(1) },
      },
    });
    [shared.scatteredSmooth.value, shared.scatteredAerosol.value] = this.target.textures;
  }

  render(
    renderer: WebGLRenderer,
    { sun, moon, moonShadow, elevationM, particles }: SkyConditions,
    exposure: number,
  ) {
    if (moonShadow) this.castShadow(moonShadow, sun.direction);
    this.pass.material.uniforms.altitude.value = elevationM / 1000;
    this.useDust(particles.dustDepth);
    const illuminances = [sun, moon].map(({ magnitude }) => magnitudeToIlluminance(magnitude));
    [sun, moon].forEach(({ direction }, side) => {
      const half = [side * WIDTH, 0, WIDTH, HEIGHT] as const;
      this.target.viewport.set(...half);
      // 清屏不受视口限制，会清掉另外半幅
      this.target.scissor.set(...half);
      const { uniforms } = this.pass.material;
      uniforms.turn.value = side ? -1 : 1;
      uniforms.sinSource.value = (moonShadow ? sun.direction : direction)[2];
      uniforms.strength.value = exposure * (moonShadow?.illuminance ?? illuminances[side]);
      renderer.setRenderTarget(this.target);
      renderer.render(this.pass, this.camera);
    });
  }

  /** 多次散射随沙尘的多少而变 */
  private useDust(depth: number) {
    const table = multipleScattering(depth);
    if (table === this.multipleTable) return;
    this.multipleTable = table;
    this.multiple.image = table;
    this.multiple.needsUpdate = true;
  }

  private castShadow({ offset, moonDistanceKm, inner, outer, profile }: MoonShadow, sun: Vec3) {
    const { uniforms } = this.pass.material;
    const turned = facing(sun);
    uniforms.moonOffset.value.set(...turned(offset));
    uniforms.sunAxis.value.set(...turned(sun));
    uniforms.moonDistance.value = moonDistanceKm;
    uniforms.contactRange.value.set(inner, outer);
    uniforms.sunlightProfile.value = profile;
  }

  dispose() {
    this.target.dispose();
    this.transmittance.dispose();
    this.multiple.dispose();
    this.pass.geometry.dispose();
    this.pass.material.dispose();
  }
}
