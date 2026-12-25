import type { CatalogObject } from '../../core/astro/catalog.ts';
import type { Language } from '../../core/astro/language.ts';
import type { SkyObject } from '../../core/astro/sky-object.ts';
import { arrangeLabels, type Box, type LabelPlacement } from '../../core/layout/labels.ts';
import { loadConstellations } from '../../data/constellations.ts';
import type { Host } from '../../state/host.ts';
import type { AnnotationId } from '../../state/scene.ts';
import type { FrameState } from '../frame.ts';
import { GRID_IDS } from '../grid.ts';
import type { Annotation, AnnotationSource, TextStyle } from './annotation.ts';
import { CatalogIndex } from './catalog-index.ts';
import { deepSkyLabels, starLabels } from './catalog-labels.ts';
import { Constellations } from './constellations.ts';
import { DailyPaths } from './daily-paths.ts';
import { drawGalacticPlane, galacticCenterLabel, galacticLabels } from './galactic-plane.ts';
import { gridLabels } from './grid-labels.ts';
import { drawHorizonTicks, horizonLabels } from './horizon-labels.ts';
import { pickObject } from './pick.ts';
import { radiantLabels } from './radiants.ts';
import { drawSelection, selectionLabel } from './selection.ts';
import { ShotFrames } from './shot-frames.ts';
import { drawHalo, drawRainbow, haloLabel, rainbowLabel } from './sky-arcs.ts';
import { type Point, SkyProjector } from './sky-projector.ts';
import { bodyLabels, cometLabels } from './solar-system.ts';
import { drawStationTracks, stationLabels } from './stations.ts';
import { FONTS } from './wording.ts';

/** 新出现的文字淡入；消失则立即生效，否则会与接替它的文字重叠 */
const FADE_IN_MS = 180;

type ShownLabel = Annotation & Box;

const fontOf = ({ size, weight = 400 }: TextStyle, language: Language) =>
  `${weight} ${size}px ${FONTS[language]}`;

/** 用二维画布绘制标注：文字清晰、可用系统字体，且不受曝光影响。 */
export class AnnotationOverlay {
  private readonly context: CanvasRenderingContext2D;
  private readonly sky = new SkyProjector();
  private readonly shots: ShotFrames;
  private readonly widths = new Map<string, number>();
  private language: Language = 'zh';
  private readonly paths = { sunPath: new DailyPaths('Sun'), moonPath: new DailyPaths('Moon') };
  private constellations = new Constellations([]);
  private catalog: { source: CatalogObject[]; stars: CatalogIndex; deepSky: CatalogIndex } = {
    source: [],
    stars: new CatalogIndex([]),
    deepSky: new CatalogIndex([]),
  };
  /** 正在显示的文字及其范围 */
  shown: ShownLabel[] = [];
  private placements = new Map<string, LabelPlacement>();
  private readonly shownSince = new Map<string, number>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    host: Host,
    invalidate: () => void,
  ) {
    this.shots = new ShotFrames(this.sky, host);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法创建二维画布');
    this.context = context;
    loadConstellations().then(
      (figures) => {
        this.constellations = new Constellations(figures);
        invalidate();
      },
      (error) => console.warn('星座连线未能载入', error),
    );
  }

  /** 返回 true 表示仍有文字在淡入 */
  draw(frame: FrameState) {
    this.sky.update(frame);
    this.language = frame.language;
    this.updateCatalog(frame.catalog);
    this.clear(frame);
    this.drawLines(frame);
    this.shown = this.arrange(this.collect(frame), frame.panels);
    const fading = this.drawLabels(frame.now);
    if (frame.selection) drawSelection(this.context, this.sky, frame);
    this.shots.draw(this.context, frame);
    return fading;
  }

  /** 按下处有画框的把手时，返回拖动的处理；画框可吸附到已标出的天体 */
  grab(point: Point, { shots }: FrameState) {
    if (!shots) return null;
    const landmarks = this.shown.filter(({ object }) => object).map(({ at }) => at);
    return this.shots.grab(point, shots, landmarks);
  }

  /** 返回光标样式 */
  hover = (point: Point | null, { shots }: FrameState) => this.shots.hover(point, shots);

  /** 点击处所属的拱桥画幅 */
  tileAt = (point: Point, { shots }: FrameState) => shots && this.shots.tileAt(point, shots);

  /** 点击处的天体：先看文字，再看附近的星点与天体轮廓 */
  objectAt(point: Point, frame: FrameState): SkyObject | null {
    const [x, y] = point;
    const labelled = this.shown.find(
      ({ object, left, top, right, bottom }) =>
        object && x >= left && x <= right && y >= top && y <= bottom,
    );
    return labelled?.object ?? pickObject(point, this.sky, frame, this.catalog);
  }

  private updateCatalog(source: CatalogObject[]) {
    if (source === this.catalog.source) return;
    const isStar = ({ kind }: CatalogObject) => kind === '恒星';
    this.catalog = {
      source,
      stars: new CatalogIndex(source.filter(isStar)),
      deepSky: new CatalogIndex(source.filter((object) => !isStar(object))),
    };
  }

  private clear({ screenRatio }: FrameState) {
    const { canvas, context } = this;
    const [width, height] = [this.sky.width, this.sky.height].map((side) =>
      Math.round(side * screenRatio),
    );
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.setTransform(screenRatio, 0, 0, screenRatio, 0, 0);
    context.clearRect(0, 0, width, height);
  }

  private drawLines(frame: FrameState) {
    const { context, sky } = this;
    const { layers } = frame;
    if (!layers.labels) return;
    if (layers.galacticPlane) drawGalacticPlane(context, sky);
    if (layers.constellations) this.constellations.draw(context, sky, frame);
    for (const id of ['sunPath', 'moonPath'] as const)
      if (layers[id]) this.paths[id].draw(context, sky, frame);
    if (layers.rainbow) drawRainbow(context, sky, frame);
    if (layers.halo) drawHalo(context, sky, frame);
    if (layers.stations) drawStationTracks(context, sky, frame);
    if (layers.compass) drawHorizonTicks(context, sky, frame);
  }

  private collect(frame: FrameState): Annotation[] {
    const { sky } = this;
    const { layers } = frame;
    const sources: Record<AnnotationId, AnnotationSource> = {
      compass: horizonLabels,
      constellations: this.constellations.labels,
      starNames: starLabels(this.catalog.stars),
      solarSystem: (...scene) => [...bodyLabels(...scene), ...cometLabels(...scene)],
      sunPath: this.paths.sunPath.labels,
      moonPath: this.paths.moonPath.labels,
      stations: stationLabels,
      deepSky: deepSkyLabels(this.catalog.deepSky),
      radiants: radiantLabels,
      galacticCenter: galacticCenterLabel,
      galacticPlane: galacticLabels,
      rainbow: rainbowLabel,
      halo: haloLabel,
    };
    return [
      ...selectionLabel(sky, frame),
      ...Object.entries(sources).flatMap(([id, source]) =>
        layers.labels && layers[id as AnnotationId] ? source(sky, frame) : [],
      ),
      ...GRID_IDS.flatMap((id) => (layers[id] ? gridLabels(id, sky, frame) : [])),
    ];
  }

  private arrange(annotations: Annotation[], panels: Box[]): ShownLabel[] {
    const requests = annotations.map((annotation) => {
      const { id, priority, style, text } = annotation;
      const [width, height] = [this.measure(text, style), lineHeight(style)];
      return { id, priority, width, height, ...anchorOf(annotation, width, height) };
    });
    const { width, height } = this.sky;
    this.placements = arrangeLabels(requests, width, height, this.placements, panels);
    return annotations.flatMap((annotation, i) => {
      const placement = this.placements.get(annotation.id);
      if (!placement) return [];
      const { left, top } = placement;
      const [right, bottom] = [left + requests[i].width, top + requests[i].height];
      return [{ ...annotation, left, top, right, bottom }];
    });
  }

  private drawLabels(now: number) {
    for (const id of this.shownSince.keys())
      if (!this.placements.has(id)) this.shownSince.delete(id);
    let fading = false;
    for (const label of this.shown) {
      const since = this.shownSince.get(label.id) ?? now;
      this.shownSince.set(label.id, since);
      const opacity = Math.min(1, (now - since) / FADE_IN_MS);
      fading ||= opacity < 1;
      this.context.globalAlpha = opacity;
      label.mark?.(this.context, label.at);
      this.drawText(label);
    }
    this.context.globalAlpha = 1;
    return fading;
  }

  private drawText({ text, style, left, top, bottom }: ShownLabel) {
    const { context } = this;
    this.applyStyle(style);
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    const middle = (top + bottom) / 2;
    // 深色描边使文字在明亮的天空上也清楚
    context.lineJoin = 'round';
    context.lineWidth = 3;
    context.strokeStyle = 'rgb(4 8 18 / 45%)';
    context.strokeText(text, left, middle);
    context.fillStyle = style.color;
    context.fillText(text, left, middle);
  }

  private applyStyle(style: TextStyle) {
    this.context.font = fontOf(style, this.language);
    this.context.letterSpacing = `${style.spacing ?? 0}px`;
  }

  private measure(text: string, style: TextStyle) {
    const key = `${fontOf(style, this.language)}|${style.spacing ?? 0}|${text}`;
    let width = this.widths.get(key);
    if (width === undefined) {
      this.applyStyle(style);
      width = this.context.measureText(text).width;
      this.widths.set(key, width);
    }
    return width;
  }
}

const lineHeight = ({ size }: TextStyle) => Math.round(size * 1.3);

/** 指定了一侧时，把文字的中心移到那里，使整个方框离开标注点 */
function anchorOf({ at: [x, y], gap, side }: Annotation, width: number, height: number) {
  if (!side) return { x, y, gap };
  const reach = (gap ?? 0) + (Math.abs(side[0]) * width + Math.abs(side[1]) * height) / 2;
  return { x: x + side[0] * reach, y: y + side[1] * reach, gap: null };
}
