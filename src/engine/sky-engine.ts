import {
  HalfFloatType,
  NoToneMapping,
  type Object3D,
  OrthographicCamera,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { TONE_CURVE } from '../core/photometry/exposure.ts';
import { DSS2_COLOR } from '../data/hips.ts';
import { loadStars } from '../data/stars.ts';
import type { Host, ShotList } from '../state/host.ts';
import { reportDownload, type SceneState, type SceneStore } from '../state/scene.ts';
import { AdaptiveResolution } from './adaptive-resolution.ts';
import { AnnotationOverlay } from './annotations/annotation-overlay.ts';
import { BLOOM_DEFINES, BLOOM_SCATTER, Bloom } from './bloom.ts';
import { discGlare } from './disc-glare.ts';
import type { FrameState, SkyLayer } from './frame.ts';
import { createFullscreenMesh } from './fullscreen.ts';
import { GRID_IDS } from './grid.ts';
import { AuroraLayer } from './layers/aurora-layer.ts';
import { BuildingsLayer } from './layers/buildings-layer.ts';
import { CloudSeaLayer } from './layers/cloud-sea-layer.ts';
import { CloudsLayer } from './layers/clouds-layer.ts';
import { CometsLayer } from './layers/comets-layer.ts';
import { CoronaLayer } from './layers/corona-layer.ts';
import { DiffuseLightLayer } from './layers/diffuse-light-layer.ts';
import { FaintStarsLayer } from './layers/faint-stars-layer.ts';
import { FallsLayer } from './layers/falls-layer.ts';
import { GridLayer } from './layers/grid-layer.ts';
import { GroundLayer } from './layers/ground-layer.ts';
import { LampsLayer } from './layers/lamps-layer.ts';
import { LoneTreesLayer } from './layers/lone-trees-layer.ts';
import { MeteorsLayer } from './layers/meteors-layer.ts';
import { MoonLayer } from './layers/moon-layer.ts';
import { PLANET_IDS } from './layers/planet-colors.ts';
import { PlanetDiscLayer } from './layers/planet-disc-layer.ts';
import { PlanetsLayer } from './layers/planets-layer.ts';
import { ShowpiecesLayer } from './layers/showpieces-layer.ts';
import { SkyGlowLayer } from './layers/sky-glow-layer.ts';
import { StarsLayer } from './layers/stars-layer.ts';
import { StationsLayer } from './layers/stations-layer.ts';
import { SunLayer } from './layers/sun-layer.ts';
import { SurveyLayer } from './layers/survey-layer.ts';
import { TreesLayer } from './layers/trees-layer.ts';
import { Mirror } from './mirror.ts';
import { createFrameBuilder } from './scene-frame.ts';
import glare from './shaders/glare.glsl?raw';
import toneMapping from './shaders/tone-mapping.frag.glsl?raw';
import { Shadows } from './shadows.ts';
import { applyView, createSkyCamera } from './sky-camera.ts';
import { SkyControls } from './sky-controls.ts';
import { createSkyUniforms, updateSkyUniforms } from './sky-uniforms.ts';
import { SkyView } from './sky-view.ts';

const MAX_PIXEL_RATIO = 2;
/** 高分屏本身足够细密，不再叠加多重采样 */
const SAMPLES = devicePixelRatio >= 2 ? 0 : 4;
/** 视角或时间相隔不超过这么久又有变化，才算连续运动；实时模式每秒走一次，不在其列 */
const CONTINUOUS_MS = 400;
/** 停下这么久后，按原分辨率补画一帧 */
const SHARPEN_AFTER_MS = 200;

/** 相机与正在查看的一张都没有变 */
const isSameShot = (a: ShotList | null, b: ShotList | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.camera === b.camera &&
    (['azimuth', 'altitude', 'roll'] as const).every(
      (angle) => a.aims[a.selected][angle] === b.aims[b.selected][angle],
    ));

/** 地平线附近的日月；更低时不投下影子 */
const LOWEST_LIGHT = 0.005;

/** 投下影子的光源：日月中较亮的一个 */
function lightOf({ lighting: { sunlight, moonlight }, sky }: FrameState) {
  const { direction } = sunlight[1] > moonlight[1] ? sky.sun : sky.moon;
  return direction[2] > LOWEST_LIGHT ? new Vector3(...direction) : null;
}

/** 画面静止时不重绘；状态变化或异步资源到达时由 invalidate 唤醒。 */
export class SkyEngine {
  private readonly canvas = document.createElement('canvas');
  private readonly labelCanvas = document.createElement('canvas');
  private readonly renderer: WebGLRenderer;
  private readonly camera = createSkyCamera();
  private readonly scenes = { celestial: new Scene(), overlay: new Scene() };
  private readonly target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    samples: SAMPLES,
    resolveDepthBuffer: false,
  });
  private readonly uniforms = createSkyUniforms();
  private readonly skyView = new SkyView(this.uniforms);
  private readonly mirror = new Mirror(this.uniforms);
  private readonly bloom = new Bloom();
  private readonly aurora = new AuroraLayer(this.uniforms);
  private readonly clouds;
  private readonly ground;
  private readonly buildings;
  private readonly trees;
  private readonly loneTrees;
  private readonly shadows;
  private readonly toneMapping = createFullscreenMesh({
    defines: {
      ...BLOOM_DEFINES,
      CONTRAST: TONE_CURVE.contrast.toFixed(3),
      MIDDLE_GRAY: TONE_CURVE.middleGray.toFixed(3),
    },
    fragmentShader: `${glare}\n${toneMapping}`,
    uniforms: {
      radiance: { value: this.target.texture },
      bloom: { value: this.bloom.texture },
      scatter: { value: 0 },
      screenSize: { value: new Vector2() },
      glareCenters: { value: [new Vector2(), new Vector2()] },
      glareSpreads: { value: [1, 1] },
      glareFluxes: { value: [new Vector3(), new Vector3()] },
      whiteBalance: { value: new Vector3() },
      exposure: this.uniforms.exposure,
      eye: this.uniforms.eye,
    },
  });
  private readonly flatCamera = new OrthographicCamera();
  private readonly buildFrame: ReturnType<typeof createFrameBuilder>;
  private readonly annotations: AnnotationOverlay;
  private frame: FrameState | null = null;
  private readonly layers: SkyLayer[] = [];
  /** 应用自行处理操作时为 null */
  private readonly controls: SkyControls | null;
  private readonly resizeObserver: ResizeObserver;
  private readonly unsubscribe: () => void;
  private frameRequest = 0;
  private lastFrame = 0;
  private readonly resolution = new AdaptiveResolution();
  /** 当前画布相对屏幕分辨率的比例 */
  private scale = 1;
  private sharpening = 0;
  /** 上一帧所画的场景 */
  private drawn: { state: SceneState; shots: ShotList | null } | null = null;
  private lastChange = 0;
  private disposed = false;

  /**
   * 不能使用 WebGL 时抛出错误。显卡重置等原因使画面丢失时调用 onLost，此后须重新创建。
   * interactive 为 false 时不响应拖动、缩放与键盘，由应用自行处理。
   */
  constructor(
    private readonly container: HTMLElement,
    private readonly scene: SceneStore,
    private readonly host: Host,
    onLost: () => void,
    { interactive = true } = {},
  ) {
    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      depth: false,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.autoClear = false;
    this.canvas.addEventListener('webglcontextlost', () => !this.disposed && onLost());
    container.append(this.canvas, this.labelCanvas);

    this.annotations = new AnnotationOverlay(this.labelCanvas, host, this.invalidate);
    this.buildFrame = createFrameBuilder(host);
    this.controls = interactive ? this.createControls() : null;
    this.clouds = new CloudsLayer(this.uniforms, this.invalidate);
    this.ground = new GroundLayer(this.uniforms, this.invalidate, (fraction) =>
      reportDownload(scene, 'imagery', fraction),
    );
    this.buildings = new BuildingsLayer(this.uniforms, this.ground);
    this.trees = new TreesLayer(this.uniforms, this.ground);
    this.loneTrees = new LoneTreesLayer(this.uniforms, this.ground, this.trees);
    this.shadows = new Shadows(this.uniforms, [this.buildings, this.trees, this.loneTrees]);
    this.addLayers(this.addStars());

    this.unsubscribe = scene.subscribe(this.invalidate);
    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(container);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameRequest);
    window.clearTimeout(this.sharpening);
    this.unsubscribe();
    this.resizeObserver.disconnect();
    this.controls?.dispose();
    for (const layer of this.layers) layer.dispose();
    this.skyView.dispose();
    this.mirror.dispose();
    this.shadows.dispose();
    this.bloom.dispose();
    this.target.dispose();
    this.renderer.dispose();
    this.canvas.remove();
    this.labelCanvas.remove();
  }

  private createControls() {
    return new SkyControls(this.container, this.scene, this.host, this.invalidate, {
      tap: this.select,
      grab: (point) => this.frame && this.annotations.grab(point, this.frame),
      hover: this.hover,
    });
  }

  private addLayers(starsLoaded: Promise<void>) {
    const report = (survey: SceneState['survey']) => {
      const { wanted, pending, stalled } = this.scene.getState().survey;
      if (survey.wanted !== wanted || survey.pending !== pending || survey.stalled !== stalled)
        this.scene.setState({ survey });
    };
    void this.addLayer(new SurveyLayer(DSS2_COLOR, this.invalidate, report, this.uniforms));
    this.addReflected(
      new DiffuseLightLayer(
        this.uniforms,
        starsLoaded,
        (milkyWay) => this.reportSource({ milkyWay }),
        (fraction) => reportDownload(this.scene, 'milkyWay', fraction),
      ),
    );
    this.addReflected(this.aurora);
    void this.addLayer(new ShowpiecesLayer(this.uniforms, this.invalidate));
    void this.addLayer(new FaintStarsLayer(this.uniforms, this.invalidate));
    this.addReflected(new CometsLayer(this.uniforms));
    this.addReflected(new PlanetsLayer(this.uniforms));
    this.addReflected(new StationsLayer(this.uniforms));
    for (const id of PLANET_IDS) void this.addLayer(new PlanetDiscLayer(id, this.uniforms));
    void this.addLayer(new CoronaLayer(this.uniforms));
    void this.addLayer(new SunLayer(this.uniforms));
    void this.addLayer(new MoonLayer(this.uniforms, this.invalidate));
    this.addReflected(new SkyGlowLayer(this.uniforms));
    this.addReflected(this.clouds);
    this.addReflected(new MeteorsLayer(this.uniforms));
    const ground = this.addLayer(this.ground);
    void ground.then(() => this.reportSource({ ground: 'ready' }));
    void this.refineGround();
    void this.addLayer(new CloudSeaLayer(this.uniforms, this.ground.terrain));
    this.addReflected(this.buildings, ground);
    this.addReflected(this.trees, ground);
    this.addReflected(this.loneTrees, ground);
    this.addReflected(new LampsLayer(this.uniforms, this.ground), ground);
    void this.addLayer(new FallsLayer(this.uniforms));
    for (const id of GRID_IDS) void this.addLayer(new GridLayer(id, this.uniforms));
  }

  private async addStars() {
    try {
      const catalog = await loadStars();
      if (this.disposed) return;
      this.addReflected(new StarsLayer(catalog, this.uniforms));
      this.reportSource({ stars: 'ready' });
    } catch (error) {
      console.warn('星表未能载入', error);
      if (!this.disposed) this.reportSource({ stars: 'unavailable' });
    }
  }

  private reportSource(change: Partial<SceneState['sources']>) {
    this.scene.setState(({ sources }) => ({ sources: { ...sources, ...change } }));
  }

  /**
   * 着色器在后台编译，编好之前先不画这一层：较长的在 Windows 上首次编译需要数秒（此后有缓存），
   * 直接绘制会使整个页面停住。after 为须先画出的另一层。
   */
  private async addLayer(layer: SkyLayer, after?: Promise<void>) {
    this.layers.push(layer);
    const scene = this.scenes[layer.pass];
    await Promise.all([this.compile(layer.object, layer.pass), after]);
    if (this.disposed) return;
    scene.add(layer.object);
    this.invalidate();
  }

  private compile(object: Object3D, pass: SkyLayer['pass']) {
    // 编译的结果与绘制的目标有关
    this.renderer.setRenderTarget(pass === 'celestial' ? this.target : null);
    return this.renderer.compileAsync(object, this.camera, this.scenes[pass]);
  }

  private async refineGround() {
    await this.ground.refine((object) => this.compile(object, this.ground.pass));
    if (this.disposed) return;
    this.reportSource({ groundDetail: 'ready' });
    this.invalidate();
  }

  /** 同时出现在水面的倒影中 */
  private addReflected(layer: SkyLayer, after?: Promise<void>) {
    this.mirror.add(layer.object);
    void this.addLayer(layer, after);
  }

  private readonly invalidate = () => {
    if (!this.disposed) this.frameRequest ||= requestAnimationFrame(this.render);
  };

  private readonly select = (point: [x: number, y: number]) => {
    if (!this.frame) return;
    const selection = this.annotations.objectAt(point, this.frame);
    const tile = selection ? null : this.annotations.tileAt(point, this.frame);
    if (tile !== null) this.host.selectShot(tile);
    this.scene.setState({ selection });
  };

  private readonly hover = (point: [x: number, y: number] | null) => {
    if (!this.frame) return;
    this.container.style.cursor = this.annotations.hover(point, this.frame);
    if (this.frame.shots) this.invalidate();
  };

  /** 所在的页签隐藏时宽高为 0，此时没有画面可画 */
  private get isHidden() {
    const { clientWidth, clientHeight } = this.container;
    return clientWidth === 0 || clientHeight === 0;
  }

  private readonly resize = () => {
    if (this.isHidden) return;
    this.resolution.reset();
    this.setScale(1);
    this.invalidate();
  };

  private get screenRatio() {
    return Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
  }

  /** 画面在屏幕上的像素尺寸，不受临时降低分辨率的影响 */
  private get screenSize() {
    const { clientWidth, clientHeight } = this.container;
    return [clientWidth * this.screenRatio, clientHeight * this.screenRatio] as const;
  }

  private setScale(scale: number) {
    const { clientWidth, clientHeight } = this.container;
    this.scale = scale;
    this.renderer.setPixelRatio(this.screenRatio * scale);
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.target.setSize(this.canvas.width, this.canvas.height);
    this.mirror.resize(this.canvas.width, this.canvas.height);
    this.bloom.resize(...this.screenSize);
  }

  /** 视角或时间连续变化时，跟不上则降低分辨率；停下后恢复。 */
  private adaptScale(state: SceneState, now: number, elapsed: number) {
    const { drawn, lastChange } = this;
    const shots = state.framing || state.viewfinder ? this.host.shots() : null;
    this.drawn = { state, shots };
    const changed =
      state.pointing !== drawn?.state.pointing ||
      state.timeMs !== drawn.state.timeMs ||
      state.place !== drawn.state.place ||
      !isSameShot(shots, drawn.shots);
    if (changed) this.lastChange = now;
    const inMotion = changed && now - lastChange < CONTINUOUS_MS;
    if (inMotion) this.resolution.sample(elapsed);
    const scale = inMotion ? this.resolution.scale : 1;
    if (scale !== this.scale) this.setScale(scale);
    window.clearTimeout(this.sharpening);
    if (scale < 1) this.sharpening = window.setTimeout(this.invalidate, SHARPEN_AFTER_MS);
  }

  /**
   * 云还画不出来时，整个天气都先不画：曝光一旦按阴天调亮，没有云的天空便一片发白。
   * 打开天气时预报多半还在下载，云的形状趁此时生成。
   */
  private drawable(state: SceneState): SceneState {
    if (!state.layers.weather || this.clouds.prepare()) return state;
    return { ...state, layers: { ...state.layers, weather: false } };
  }

  private updateToneMapping(frame: FrameState) {
    const { uniforms } = this.toneMapping.material;
    uniforms.scatter.value = BLOOM_SCATTER[frame.viewing];
    uniforms.whiteBalance.value.set(...frame.whiteBalance);
    uniforms.screenSize.value.set(...this.screenSize);
    (['Sun', 'Moon'] as const).forEach((id, i) => {
      const { center, spread, flux } = discGlare(frame, id, ...this.screenSize);
      uniforms.glareCenters.value[i].set(...center);
      uniforms.glareSpreads.value[i] = spread;
      uniforms.glareFluxes.value[i].set(...flux);
    });
  }

  private readonly render = (now: number) => {
    if (this.isHidden) {
      this.frameRequest = 0;
      return;
    }
    // 静止后重新开始时，不把空闲时间算进动画步长
    const elapsed = now - this.lastFrame;
    this.lastFrame = now;
    const moving = this.controls?.step(now, Math.min(50, elapsed)) ?? false;
    const state = this.scene.getState();
    this.adaptScale(state, now, elapsed);

    const { width, height } = this.canvas;
    const { screenRatio } = this;
    const pixelRatio = this.renderer.getPixelRatio();
    const size = { width, height, pixelRatio, screenRatio };
    const frame = this.buildFrame(this.drawable(state), size, now);
    this.frame = frame;
    applyView(this.camera, frame.view);
    updateSkyUniforms(this.uniforms, frame);
    const animating = this.layers.map((layer) => layer.update(frame)).some(Boolean);

    this.skyView.render(this.renderer, frame.sky, frame.exposure);
    this.aurora.drawFootprint(this.renderer);
    this.buildings.upload(this.renderer);
    this.trees.prepare(this.renderer, this.loneTrees.isNeeded);
    this.shadows.render(this.renderer, lightOf(frame));
    if (frame.waterLevelM !== null)
      this.mirror.render(this.renderer, this.scenes.celestial, this.camera, frame.waterLevelM);
    this.renderer.setRenderTarget(this.target);
    this.renderer.clear();
    this.renderer.render(this.scenes.celestial, this.camera);
    this.bloom.render(this.renderer, this.target.texture);
    this.updateToneMapping(frame);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.toneMapping, this.flatCamera);
    this.renderer.render(this.scenes.overlay, this.camera);
    const fading = this.annotations.draw(frame);

    // 在绘制之后清零，避免本帧内的状态写入重复排队
    this.frameRequest = 0;
    if (moving || frame.moving || animating || fading) this.invalidate();
  };
}
