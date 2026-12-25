import {
  DataTexture,
  Group,
  LinearFilter,
  RedFormat,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { BUILT_UP_SIZE } from '../../core/buildings/built-up.ts';
import { isFloodlit, litShares } from '../../core/buildings/lamps.ts';
import { smoothstep } from '../../core/math/smoothstep.ts';
import { LAMP_COLOR } from '../../core/photometry/light-pollution.ts';
import { eastNorthOf } from '../../core/terrain/geodesy.ts';
import type { Buildings } from '../../data/buildings.ts';
import { BuildingShadows } from '../building-shadows.ts';
import { type FrameState, RENDER_ORDER, type SkyLayer } from '../frame.ts';
import type { SkyUniforms } from '../sky-uniforms.ts';
import { replaceTexture } from './array-texture.ts';
import { BuildingMeshes } from './building-meshes.ts';
import type { GroundLayer } from './ground-layer.ts';
import { placeholder } from './map-texture.ts';

/** 地平线附近的日月；更低时不投下影子 */
const LOWEST_LIGHT = 0.005;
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
export class BuildingsLayer implements SkyLayer {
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
  private readonly casting = new Scene();
  private readonly shadows;
  private ground: FrameState['ground'] = null;
  /** 现有地形所属的机位；移动后，新地形就绪前仍是原来的 */
  private home: FrameState['site'] | null = null;
  /** 每当建筑更换或移动就换成新的，影子据此重画 */
  private placement = {};
  /** 投下影子的光源 */
  private light: Vector3 | null = null;

  constructor(
    private readonly shared: SkyUniforms,
    terrainUniforms: GroundLayer['terrain'],
  ) {
    this.shadows = new BuildingShadows(shared);
    this.uniforms = { ...shared, ...terrainUniforms };
    this.precompiled = new BuildingMeshes(null, this.uniforms);
    this.object.add(this.precompiled.object);
    this.casting.add(this.precompiled.casting);
  }

  update(frame: FrameState) {
    const { buildings, ground, outlook, site } = frame;
    const { shared } = this;
    const moved = ground !== this.ground;
    if (moved) {
      this.ground = ground;
      this.home = site;
    }
    if (buildings !== ((this.next ?? this.current)?.buildings ?? null)) this.prepare(buildings);
    const replaced = this.next ? this.next.isUploaded : buildings === null && this.current !== null;
    if (replaced) this.replace(frame);
    if ((moved || replaced) && ground && this.home) {
      for (const meshes of [this.former, this.current])
        this.settle(meshes, ground, outlook, this.home);
      this.placement = {};
    }
    const fading = this.fade(frame.now);

    const { count, farCount } = this.current?.buildings ?? { count: 0, farCount: 0 };
    this.object.visible = frame.layers.ground && count + farCount > 0;
    const floodlit = isFloodlit(frame.localHour, Math.asin(frame.sky.sun.direction[2]));
    for (const meshes of [this.former, this.current]) {
      meshes?.uniforms.litShares.value.set(...litShares(frame.localHour));
      if (meshes) meshes.uniforms.floodlit.value = Number(floodlit);
    }
    shared.streetLight.value.set(...LAMP_COLOR).multiplyScalar(frame.streetLight);
    const { sunlight, moonlight } = frame.lighting;
    const { direction } = sunlight[1] > moonlight[1] ? frame.sky.sun : frame.sky.moon;
    this.light =
      this.object.visible && direction[2] > LOWEST_LIGHT ? new Vector3(...direction) : null;
    return fading || this.next !== null;
  }

  private prepare(buildings: Buildings | null) {
    this.next?.dispose();
    this.next = buildings
      ? new BuildingMeshes(buildings, this.uniforms, this.object.layers.mask)
      : null;
  }

  /** 换上新的一份。原来的还在画面中时，两份交替一小段时间 */
  private replace({ now, reducedMotion }: FrameState) {
    this.remove(this.former);
    this.former = this.current;
    this.current = this.next;
    this.next = null;
    if (this.former) this.casting.remove(this.former.casting);
    if (this.current) {
      this.current.renderOrder = RENDER_ORDER.buildings;
      this.object.add(this.current.object);
      this.casting.add(this.current.casting);
    }
    this.fadeStart = now;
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

  /** 按机位与地形放好 */
  private settle(
    meshes: BuildingMeshes | null,
    { levels }: NonNullable<FrameState['ground']>,
    { eyeHeightM }: FrameState['outlook'],
    home: FrameState['site'],
  ) {
    if (!meshes?.buildings) return;
    const { site } = meshes.buildings;
    const [east, north] = eastNorthOf(home)(site);
    const up = site.elevationM - levels[0].groundElevationM - eyeHeightM;
    meshes.uniforms.shift.value.set(east, north, up);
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

  /** 绘制画面之前，先由光源的方向画一遍，并为将要换上的一份传送贴图 */
  castShadows(renderer: WebGLRenderer) {
    this.next?.upload(renderer);
    const extent = this.current?.extent ?? null;
    this.shadows.render(renderer, this.casting, this.light, extent, this.placement);
  }

  dispose() {
    this.shadows.dispose();
    this.shared.builtUp.value.dispose();
    for (const meshes of [this.precompiled, this.former, this.current, this.next])
      this.remove(meshes);
  }
}
