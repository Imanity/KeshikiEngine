import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parseStations } from '../../core/astro/station.ts';
import fixture from '../../core/astro/stations.fixture.json' with { type: 'json' };
import { angleBetween, combine, RAD } from '../../core/math/vec3.ts';
import { HALO_RADIUS, RAINBOW } from '../../core/weather/sky-arcs.ts';
import { loadCatalog } from '../../data/catalog.ts';
import { fakeScene } from '../../state/fake-scene.ts';
import type { AnnotationId, LayerId, SkyPointing } from '../../state/scene.ts';
import { createFrameBuilder } from '../scene-frame.ts';
import { AnnotationOverlay } from './annotation-overlay.ts';
import { SkyProjector } from './sky-projector.ts';

const SIZE = { width: 1600, height: 900, pixelRatio: 1, screenRatio: 1 };
const { scene, host } = fakeScene();
const buildFrame = createFrameBuilder(host);
let overlay: AnnotationOverlay;

const TOGGLES: Record<AnnotationId, string[]> = {
  compass: ['compass'],
  constellations: ['constellation'],
  starNames: ['star'],
  solarSystem: ['body', 'comet'],
  sunPath: ['pathSun'],
  moonPath: ['pathMoon'],
  stations: ['station'],
  deepSky: ['deep'],
  radiants: ['radiant'],
  galacticCenter: ['galactic'],
  galacticPlane: ['galactic'],
  rainbow: ['rainbow'],
  halo: ['halo'],
};
const IDS = Object.keys(TOGGLES) as AnnotationId[];

const setLayers = (layers: Partial<Record<LayerId, boolean>>) =>
  scene.setState((state) => ({ layers: { ...state.layers, ...layers } }));
const only = (enabled: AnnotationId[]) =>
  setLayers(Object.fromEntries(IDS.map((id) => [id, enabled.includes(id)])));

function show(pointing: SkyPointing) {
  scene.setState({ pointing });
  const frame = buildFrame(scene.getState(), SIZE, 0);
  overlay.draw(frame);
  return { frame, labels: overlay.shown };
}
const kindsShown = (pointing: SkyPointing) =>
  new Set(show(pointing).labels.map(({ id }) => id.split(':')[0]));

/** 朝南的整片天空，含银心、月亮、宝瓶座 δ 南支流星雨的辐射点与各类天体 */
const SOUTH = { azimuth: 180 * RAD, altitude: 25 * RAD, fov: 110 * RAD };
/** 夏天的太阳从南面过得太高，西面才看得到它的轨迹 */
const WEST = { ...SOUTH, azimuth: 270 * RAD };

/** 傍晚，太阳在西面，高约 15° */
const EVENING = Date.parse('2027-08-11T11:00:00Z');
/** 此刻国际空间站在西面，高 40° 以上 */
const PASSING = Date.parse('2026-11-03T22:38:00Z');

beforeAll(async () => {
  const items = await loadCatalog();
  const stations = parseStations(JSON.stringify(fixture.elements));
  scene.setState({
    catalog: { status: 'ready', items },
    stations: { status: 'ready', items: stations },
  });
  await new Promise<void>((resolve) => {
    overlay = new AnnotationOverlay(document.createElement('canvas'), host, resolve);
  });
});

beforeEach(() => {
  scene.setState({ timeMs: Date.parse('2027-08-11T16:30:00Z'), selection: null, panels: [] });
  setLayers({ labels: true, horizontalGrid: false, equatorialGrid: false, eclipticGrid: false });
  only(IDS);
});

describe('标注', () => {
  it('任意视场下文字互不重叠，也不伸出画面或压住面板', () => {
    setLayers({ horizontalGrid: true, equatorialGrid: true, eclipticGrid: true });
    const panels = [{ left: 0, top: 0, right: 240, bottom: 90 }];
    scene.setState({ panels });
    let total = 0;
    for (let i = 0; i < 300; i++) {
      // 视场按对数均匀分布于 0.1°–170°，方向沿黄金角散布
      const fov = 0.1 * 1700 ** ((i * 0.6180339) % 1) * RAD;
      const altitude = Math.asin(-0.1 + 1.09 * ((i * 0.7548777) % 1));
      const { labels } = show({ azimuth: (i * 2.3999632) % (2 * Math.PI), altitude, fov });
      total += labels.length;
      const boxes = [...labels, ...panels.map((panel) => ({ ...panel, text: '面板' }))];
      for (const [k, a] of boxes.entries()) {
        expect(a.left >= 0 && a.top >= 0 && a.right <= 1600 && a.bottom <= 900).toBe(true);
        for (const b of boxes.slice(k + 1)) {
          const apart =
            a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
          if (!apart) throw new Error(`「${a.text}」与「${b.text}」重叠，视场 ${fov / RAD}°`);
        }
      }
    }
    expect(total).toBeGreaterThan(3000);
  });

  it.each(IDS)('%s 可以单独开关', (id) => {
    const pointing = id === 'sunPath' || id === 'stations' ? WEST : SOUTH;
    if (id === 'stations') scene.setState({ timeMs: PASSING });
    if (id === 'rainbow') scene.setState({ timeMs: EVENING });
    const all = kindsShown(pointing);
    only([id]);
    const alone = kindsShown(pointing);
    expect(alone.size).toBeGreaterThan(0);
    for (const kind of alone) expect(TOGGLES[id]).toContain(kind);
    // 银心既可单独标出，也随银道标出
    only(IDS.filter((other) => !TOGGLES[other].some((kind) => TOGGLES[id].includes(kind))));
    const others = kindsShown(pointing);
    for (const kind of TOGGLES[id]) expect(others).not.toContain(kind);
    expect(all.size).toBeGreaterThanOrEqual(others.size);
  });

  it.each([
    ['rainbow', EVENING, 90, 40, 100],
    ['rainbow', EVENING, 60, 20, 45],
    ['halo:Sun', EVENING, 270, 15, 60],
    ['halo:Sun', EVENING, 300, 25, 45],
    ['halo:Moon', Date.parse('2027-08-11T16:30:00Z'), 220, 25, 110],
  ] as const)(
    '%s 与天体的夹角符合几何计算，文字不压住弧线',
    (id, timeMs, azimuth, altitude, fov) => {
      scene.setState({ timeMs });
      only(['rainbow', 'halo']);
      const { frame, labels } = show({
        azimuth: azimuth * RAD,
        altitude: altitude * RAD,
        fov: fov * RAD,
      });
      const label = labels.find((shown) => shown.id === id);
      if (!label) throw new Error('应标出');
      const { Sun, Moon } = frame.bodies;
      const [center, radius] =
        id === 'rainbow'
          ? [combine([-1, Sun.apparent]), RAINBOW.red]
          : [(id === 'halo:Sun' ? Sun : Moon).apparent, HALO_RADIUS];
      const sky = new SkyProjector();
      sky.update(frame);
      const distance = (x: number, y: number) => angleBetween(sky.toDirection([x, y]), center);
      expect(distance(...label.at) / RAD).toBeCloseTo(radius / RAD, 2);
      const { left, right, top, bottom } = label;
      for (const x of [left, (left + right) / 2, right])
        for (const y of [top, bottom]) expect(distance(x, y) > radius).toBe(id === 'rainbow');
    },
  );

  it('白天不标出看不见的恒星、星座与深空天体', () => {
    scene.setState({ timeMs: Date.parse('2027-08-11T05:00:00Z') });
    const kinds = kindsShown({ azimuth: 180 * RAD, altitude: 60 * RAD, fov: 110 * RAD });
    expect(kinds).toContain('body');
    for (const kind of ['star', 'constellation', 'deep']) expect(kinds).not.toContain(kind);
  });

  it.each([
    ['zh', '南', '月亮', '人马座'],
    ['en', 'S', 'Moon', 'Sagittarius'],
    ['ja', '南', '月', 'いて座'],
  ] as const)('标注可换成 %s', (language, ...expected) => {
    scene.setState({ language });
    const texts = show(SOUTH).labels.map(({ text }) => text);
    scene.setState({ language: 'zh' });
    for (const text of expected) expect(texts).toContain(text);
  });

  it('日月、行星、彗星与空间站的名称可以分别关闭', () => {
    const { names } = scene.getState();
    const around = [0, 90, 180, 270].map((azimuth) => ({ ...SOUTH, azimuth: azimuth * RAD }));
    const shownWith = (part: Partial<typeof names>) => {
      scene.setState({ names: { ...names, ...part } });
      const ids = around.flatMap((pointing) => show(pointing).labels.map(({ id }) => id));
      scene.setState({ names });
      return new Set(ids);
    };
    only(['solarSystem']);
    const planets = shownWith({ sun: false, moon: false, comets: false });
    expect(planets.size).toBeGreaterThan(0);
    expect(planets).not.toContain('body:Moon');
    expect(shownWith({ planets: false, comets: false })).toEqual(new Set(['body:Moon']));
    scene.setState({ timeMs: PASSING });
    only(['stations']);
    expect(shownWith({}).size).toBeGreaterThan(0);
    expect(shownWith({ stations: false }).size).toBe(0);
  });

  it('总开关关闭后只剩选中的天体', () => {
    const { labels } = show(SOUTH);
    const chosen = labels.find(({ id }) => id.startsWith('star:'))?.object ?? null;
    setLayers({ labels: false });
    scene.setState({ selection: chosen });
    expect(show(SOUTH).labels.map(({ id }) => id)).toEqual(['selection']);
  });

  it('点击文字或星点选中对应的天体，点击空处为空', () => {
    const { frame, labels } = show(SOUTH);
    for (const { object, at, left, right, top, bottom } of labels) {
      if (!object) continue;
      const middle: [number, number] = [(left + right) / 2, (top + bottom) / 2];
      expect(overlay.objectAt(middle, frame)?.names[0]).toBe(object.names[0]);
      if (object.kind === '太阳系' || object.kind === '恒星')
        expect(overlay.objectAt(at, frame)).not.toBeNull();
    }
    const compass = labels.find(({ id }) => id === 'compass:180');
    if (!compass) throw new Error('应标出正南');
    expect(overlay.objectAt([compass.left + 2, compass.bottom - 2], frame)).toBeNull();
  });
});
