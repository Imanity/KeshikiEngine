import { DataTexture, Group, LinearFilter, RedFormat, type WebGLRenderer } from 'three';
import { BUILT_UP_SIZE } from '../../core/buildings/built-up.ts';
import { landmarkLampsLit, litShares } from '../../core/buildings/lamps.ts';
import { smoothstep } from '../../core/math/smoothstep.ts';
import { LAMP_COLOR } from '../../core/photometry/light-pollution.ts';
import type { Buildings } from '../../data/buildings.ts';
import type { FrameState, SkyLayer, Vantage } from '../frame.ts';
import type { Caster } from '../shadows.ts';
import { shiftFrom } from '../shift-from.ts';
import type { SkyUniforms } from '../sky-uniforms.ts';
import { replaceTexture } from './array-texture.ts';
import { BuildingMeshes } from './building-meshes.ts';
import type { GroundLayer } from './ground-layer.ts';
import { placeholder } from './map-texture.ts';

/** 换上新的一份建筑所用的时间，毫秒 */
const FADE_MS = 900;

function builtUpTexture({ builtUp }: Buildings) {
  const texture = new DataTexture(builtUp, BUILT_UP_SIZE, BUILT_UP_SIZE, RedFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** 四周的建筑。接在地面之后绘制，由深度缓冲决定与山体、彼此之间的遮挡。 */
export class BuildingsLayer implements SkyLayer, Caster {
  readonly pass = 'celestial';
  readonly object = new Group();
  private readonly uniforms;
  /** 一直留着，着色器程序才不会因为没有材质使用而被释放 */
  private readonly precompiled;
  private current: BuildingMeshes | null = null;
  /** 贴图还没有传完的一份，传完再换上 */
  private next: BuildingMeshes | null = null;
  /** 正在淡出的一份 */
  private former: BuildingMeshes | null = null;
  private fadeStart = 0;
  readonly casting = new Group();
  placement = {};

  constructor(
    private readonly shared: SkyUniforms,
    { terrain, snowfall, roadway }: GroundLayer,
  ) {
    this.uniforms = { ...shared, ...terrain, ...snowfall, ...roadway };
    this.precompiled = new BuildingMeshes(null, this.uniforms);
    this.object.add(this.precompiled.object);
    this.casting.add(this.precompiled.casting);
  }

  update(frame: FrameState) {
    const { buildings, ground, vantage } = frame;
    const { shared } = this;
    if (buildings !== ((this.next ?? this.current)?.buildings ?? null)) this.prepare(buildings);
    const replaced = this.next ? this.next.isUploaded : buildings === null && this.current !== null;
    if (replaced) this.replace(frame);
    if (ground && vantage)
      for (const meshes of [this.former, this.current]) this.settle(meshes, ground, vantage);
    const reflected = frame.waterLevelM === null ? null : -2 * frame.waterLevelM;
    for (const meshes of [this.former, this.current]) meshes?.cull(frame.view, reflected);
    const fading = this.fade(frame.now);

    const { count, farCount } = this.current?.buildings ?? { count: 0, farCount: 0 };
    this.object.visible = frame.layers.ground && count + farCount > 0;
    const sunAltitude = Math.asin(frame.sky.sun.direction[2]);
    for (const meshes of [this.former, this.current]) {
      meshes?.uniforms.litShares.value.set(...litShares(frame.localHour));
      meshes?.uniforms.landmarkLamps.value.set(...landmarkLampsLit(frame.localHour, sunAltitude));
    }
    shared.lampsLit.value = frame.lampsLit;
    shared.streetLight.value.set(...LAMP_COLOR).multiplyScalar(frame.streetLight);
    return fading || this.next !== null;
  }

  private prepare(buildings: Buildings | null) {
    this.next?.dispose();
    this.next = buildings ? new BuildingMeshes(buildings, this.uniforms) : null;
  }

  /** 换上新的一份。原来的还在画面中时，两份交替一小段时间 */
  private replace({ now, reducedMotion }: FrameState) {
    this.remove(this.former);
    this.former = this.current;
    this.current = this.next;
    this.next = null;
    if (this.former) this.casting.remove(this.former.casting);
    if (this.current) {
      this.object.add(this.current.object);
      this.casting.add(this.current.casting);
    }
    this.fadeStart = now;
    this.placement = {};
    if (!this.current || reducedMotion) {
      this.remove(this.former);
      this.former = null;
    }
    const buildings = this.current?.buildings;
    replaceTexture(
      this.shared.builtUp,
      buildings ? builtUpTexture(buildings) : placeholder([0, 0, 0]),
    );
  }

  private remove(meshes: BuildingMeshes | null) {
    if (!meshes) return;
    this.object.remove(meshes.object);
    this.casting.remove(meshes.casting);
    meshes.dispose();
  }

  /** 按眼睛所在与地形放好 */
  private settle(
    meshes: BuildingMeshes | null,
    ground: NonNullable<FrameState['ground']>,
    vantage: Vantage,
  ) {
    if (!meshes?.buildings) return;
    const [east, north, up] = shiftFrom(vantage, ground, meshes.buildings);
    meshes.place(east, north, up);
    if (meshes === this.current) this.shared.builtUpCenter.value.set(east, north);
  }

  /** 逐个像素由旧的换成新的；返回是否还没有换完 */
  private fade(now: number) {
    const progress = this.former ? smoothstep(0, FADE_MS, now - this.fadeStart) : 1;
    this.former?.uniforms.shown.value.set(progress, 1);
    this.current?.uniforms.shown.value.set(0, progress);
    if (progress < 1) return true;
    this.remove(this.former);
    this.former = null;
    return false;
  }

  get extent() {
    return this.object.visible ? (this.current?.extent ?? null) : null;
  }

  /** 绘制画面之前，为将要换上的一份传送贴图 */
  upload(renderer: WebGLRenderer) {
    this.next?.upload(renderer);
  }

  dispose() {
    this.shared.builtUp.value.dispose();
    for (const meshes of [this.precompiled, this.former, this.current, this.next])
      this.remove(meshes);
  }
}
