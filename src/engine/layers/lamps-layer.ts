import {
  AddEquation,
  Color,
  CustomBlending,
  GLSL3,
  Group,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MinEquation,
  OneFactor,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import {
  COOL_LAMP,
  isFloodlit,
  RED_LAMP,
  streetLampsLit,
  WARM_LAMP,
} from '../../core/buildings/lamps.ts';
import type { Vec3 } from '../../core/math/vec3.ts';
import { LIGHT_STRIDE } from '../../core/roads/street-lamps.ts';
import { eastNorthOf } from '../../core/terrain/geodesy.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import fragmentShader from '../shaders/light.frag.glsl?raw';
import vertexShader from '../shaders/light.vert.glsl?raw';
import placed from '../shaders/placed.glsl?raw';
import terrain from '../shaders/terrain.glsl?raw';
import { shiftFrom } from '../shift-from.ts';
import { GLSL, type SkyUniforms } from '../sky-uniforms.ts';
import type { GroundLayer } from './ground-layer.ts';
import { SPREAD } from './points-layer.ts';
import { TERRAIN_DEFINES } from './terrain-uniforms.ts';

const NOTHING: Float32Array = new Float32Array(LIGHT_STRIDE);

/** 一组同时亮灭的灯 */
class Circuit {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private lights: Float32Array = NOTHING;

  constructor(
    shared: Record<string, { value: unknown }>,
    { warm, cool, ...looks }: { warm: Vec3; cool: Vec3; grounded: boolean; shaded: boolean },
  ) {
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      defines: TERRAIN_DEFINES,
      vertexShader: [GLSL.constants, terrain, placed, vertexShader].join('\n'),
      fragmentShader,
      uniforms: {
        ...shared,
        shift: { value: new Vector3() },
        lit: { value: 0 },
        warm: { value: new Color(...warm) },
        cool: { value: new Color(...cool) },
        grounded: { value: looks.grounded },
        shaded: { value: looks.shaded },
      },
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      blendEquation: AddEquation,
      // 第四通道是负的距离，见 light.frag.glsl
      blendEquationAlpha: MinEquation,
    });
    this.mesh = new Mesh(this.createGeometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = RENDER_ORDER.lamps;
  }

  private createGeometry() {
    const quad = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    const buffer = new InstancedInterleavedBuffer(this.lights, LIGHT_STRIDE);
    geometry.setAttribute('origin', new InterleavedBufferAttribute(buffer, 3, 0));
    geometry.setAttribute('power', new InterleavedBufferAttribute(buffer, 2, 3));
    geometry.instanceCount = this.lights === NOTHING ? 0 : this.lights.length / LIGHT_STRIDE;
    return geometry;
  }

  /** lights 见 packLights；lit 为亮着的程度，shift 为坐标的原点相对眼睛的位移 */
  update(lights: Float32Array | undefined, lit: number, shift: Vec3) {
    if (lights && lights !== this.lights) {
      this.lights = lights;
      this.mesh.geometry.dispose();
      this.mesh.geometry = this.createGeometry();
    }
    this.mesh.visible = !!lights && lights.length > 0 && lit > 0;
    const { uniforms } = this.mesh.material;
    uniforms.lit.value = lit;
    uniforms.shift.value.set(...shift);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** 夜里的点点灯光：路灯、大桥主缆上的灯与高楼顶上的障碍灯。接在建筑之后绘制，被楼与山挡住的看不见 */
export class LampsLayer implements SkyLayer {
  readonly pass = 'celestial';
  readonly object = new Group();
  private readonly spread = { value: SPREAD };
  private readonly circuits;

  constructor(shared: SkyUniforms, { terrain }: GroundLayer) {
    const uniforms = { ...shared, ...terrain, spread: this.spread };
    const street = { warm: WARM_LAMP, cool: COOL_LAMP, shaded: true };
    const steady = { grounded: false, shaded: false };
    this.circuits = {
      streets: new Circuit(uniforms, { ...street, grounded: true }),
      decks: new Circuit(uniforms, { ...street, grounded: false }),
      cables: new Circuit(uniforms, { ...steady, warm: COOL_LAMP, cool: COOL_LAMP }),
      beacons: new Circuit(uniforms, { ...steady, warm: RED_LAMP, cool: RED_LAMP }),
    };
    for (const { mesh } of Object.values(this.circuits)) this.object.add(mesh);
  }

  update({ roads, buildings, ground, vantage, layers, pixelRatio, ...frame }: FrameState) {
    this.object.visible = layers.ground && ground !== null && vantage !== null;
    if (!ground || !vantage) return false;
    this.spread.value = SPREAD * Math.max(1, pixelRatio);
    const { streets, decks, cables, beacons } = this.circuits;
    const [east, north] = roads ? eastNorthOf(vantage)(roads.site) : [0, 0];
    streets.update(roads?.lamps, frame.lampsLit, [east, north, 0]);
    const lights = buildings?.lights;
    const shift: Vec3 = buildings ? shiftFrom(vantage, ground, buildings) : [0, 0, 0];
    const sunAltitude = Math.asin(frame.sky.sun.direction[2]);
    decks.update(lights?.decks, frame.lampsLit, shift);
    cables.update(lights?.cables, Number(isFloodlit(frame.localHour, sunAltitude)), shift);
    beacons.update(lights?.beacons, streetLampsLit(sunAltitude), shift);
    return false;
  }

  dispose() {
    for (const circuit of Object.values(this.circuits)) circuit.dispose();
  }
}
