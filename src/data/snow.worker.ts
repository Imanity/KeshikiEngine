import { LEVEL_REACH } from '../core/terrain/ground-levels.ts';
import { bringForward, CHANGING_LEVELS, DAY_MS, snowChange } from '../core/terrain/snow-change.ts';
import { analyseSnow, completeSnow, REGION_RADIUS_M, soften } from '../core/terrain/snow-line.ts';
import {
  alignSurvey,
  drapeSnow,
  isSeen,
  type SnowStates,
  UNSEEN,
  visibleCells,
} from '../core/terrain/snow-survey.ts';
import type { Snow, SnowReply, SnowRequest, SnowSource } from './snow.ts';
import { surveySnow } from './snow-scenes.ts';
import { keepRecent, latestSnow } from './snow-store.ts';
import { loadSnowDepths } from './weather.ts';

/** 往前找这么久的影像；多云的地方也大多能凑齐 */
const LOOK_BACK_MS = 45 * DAY_MS;
/** 往年同期：日期前后各这么久 */
const AROUND_MS = 12 * DAY_MS;
/** 只为比较各年时，较粗的影像已经足够，每景只需一次请求 */
const COMPARING_SPACING_M = 320;
/**
 * 影像的像素最多比地形的格子宽这么多倍。再细一档，下载量是四倍，
 * 而雪缘在格子以内本来就由地表的明暗勾出。
 */
const COARSER_THAN_CELL = 1.5;
/** 雪深通常一秒内取到，不必让整幅积雪等它 */
const DEPTHS_TIMEOUT_MS = 10_000;
/** 更远的地方几乎融入空气透视，只按模型推算 */
const SURVEYED_LEVELS = 5;

/** 用来分析雪线的一级：最细而又足以覆盖 REGION_RADIUS_M 的 */
const regionOf = (levels: SnowRequest['levels']) =>
  levels.findIndex(({ spacingM }) => LEVEL_REACH * spacingM >= REGION_RADIUS_M);

/** 各级地形的积雪图。分析雪线的范围内需要全部，其余只需要看得见的部分。 */
function survey(
  { skyline, levels, former, everywhere, ...place }: SnowRequest,
  searched: SnowSource['searched'],
) {
  const region = regionOf(levels);
  const report = averaged(SURVEYED_LEVELS);
  return Promise.all(
    levels.slice(0, SURVEYED_LEVELS).map((level, i) => {
      const beyondM = i === 0 ? 0 : LEVEL_REACH * levels[i - 1].spacingM;
      const wanted = visibleCells(level, skyline, place, beyondM);
      if (everywhere && i <= region) wanted.fill(1);
      if (i === region) markRegion(level, wanted);
      return surveySnow(level, wanted, COARSER_THAN_CELL * level.spacingM, searched, {
        former: former?.surveys[i],
        onProgress: (fraction) => report(i, fraction),
      });
    }),
  );
}

/** 汇总 count 项各自的进度 */
function averaged(count: number) {
  const fractions = new Array<number>(count).fill(0);
  return (index: number, fraction: number) => {
    fractions[index] = fraction;
    const progress = fractions.reduce((sum, value) => sum + value, 0) / count;
    self.postMessage({ progress } satisfies SnowReply);
  };
}

/** 标出机位四周 REGION_RADIUS_M 以内的格子 */
function markRegion({ size, spacingM }: SnowRequest['levels'][number], cells: Uint8Array) {
  const radius = REGION_RADIUS_M / spacingM;
  for (let i = 0; i < cells.length; i++)
    if (Math.hypot((i % size) - size / 2, Math.floor(i / size) - size / 2) < radius) cells[i] = 1;
  return cells;
}

/** 各级地形中地面的状态。近处眼下看不见的地方没有细看，由较粗的一级代替 */
function statesOf(levels: SnowRequest['levels'], surveys: SnowSource['surveys']): SnowStates[] {
  const regionIndex = regionOf(levels);
  return levels.map((level, i) => {
    const cells = level.size ** 2;
    if (!surveys[i]) return { ground: new Uint8Array(cells), seenOn: new Uint16Array(cells) };
    const states = alignSurvey(surveys[i], level);
    if (i >= regionIndex) return states;
    const coarser = alignSurvey(surveys[regionIndex], level);
    states.ground.forEach((state, cell) => {
      if (isSeen(state)) return;
      states.ground[cell] = coarser.ground[cell];
      states.seenOn[cell] = coarser.seenOn[cell];
    });
    return states;
  });
}

const overlay = (cover: Uint8Array, fallen: Uint8Array) =>
  cover.map((share, i) => share + ((255 - share) * fallen[i]) / 255);

/** 由积雪图推算没看清的部分与此后的变化，并铺到地形上。影像与雪深都没有时为 null */
function drape({ skyline, levels, ...place }: SnowRequest, source: SnowSource): Snow | null {
  const { surveys, depths, searched } = source;
  const regionIndex = regionOf(levels);
  const region = levels[regionIndex];
  const around = markRegion(region, new Uint8Array(region.size ** 2));
  const states = statesOf(levels, surveys);
  const seen = analyseSnow(
    region,
    states[regionIndex].ground.map((state, i) => (around[i] ? state : UNSEEN)),
  );
  if (!seen && !depths) return null;

  const change = depths && snowChange(depths, place.longitude, searched[1]);
  const { fromMs, toMs } = seen ? surveys[regionIndex] : { fromMs: 0, toMs: searched[1] };
  const maps = levels.map((window, i) => {
    const { ground, fallen } =
      change && i < CHANGING_LEVELS
        ? bringForward(window, states[i], change, fromMs / DAY_MS)
        : { ground: states[i].ground, fallen: new Uint8Array(window.size ** 2) };
    // 近处沿用周围的规律；远处自成一体，看清的太少时才借用
    const model = ((i > regionIndex && analyseSnow(window, ground)) || seen)?.model;
    const cover = completeSnow(window, ground, model);
    return { window, cover, fallen, current: overlay(cover, fallen) };
  });
  return {
    cover: maps.map(({ window, cover }) => soften(cover, window.size)),
    fallen: maps.slice(0, CHANGING_LEVELS).map(({ window, fallen }) => soften(fallen, window.size)),
    windows: levels.map(({ zoom, left, top, size }) => ({ zoom, left, top, size })),
    relief: drapeSnow(
      skyline,
      place,
      maps.map(({ window, current }) => ({ window, cover: current })),
    ),
    pattern: seen?.pattern ?? { kind: 'unseen' },
    share: seen?.share ?? 0,
    currentShare: depths && shareWithin(around, maps[regionIndex].current),
    fromMs,
    toMs,
    source,
  };
}

/** 标出的格子中，过半被雪覆盖的比例 */
function shareWithin(cells: Uint8Array, cover: Uint8Array) {
  let [snowy, all] = [0, 0];
  cells.forEach((marked, i) => {
    if (!marked) return;
    all++;
    if (cover[i] > 127) snowy++;
  });
  return snowy / all;
}

/** 往年同期：选出积雪面积居中的一年，并给出各年雪线的范围。没有可用的影像时为 null */
async function comparePast({ levels }: SnowRequest, datesMs: number[]) {
  const region = levels[regionOf(levels)];
  const years = await Promise.all(
    datesMs.map(async (dateMs) => {
      const searched: SnowSource['searched'] = [dateMs - AROUND_MS, dateMs + AROUND_MS];
      const wanted = markRegion(region, new Uint8Array(region.size ** 2));
      const { ground } = await surveySnow(region, wanted, COMPARING_SPACING_M, searched);
      const analysis = analyseSnow(region, ground);
      return analysis && { ...analysis, searched };
    }),
  );
  const known = years.filter((year) => year !== null).sort((a, b) => a.share - b.share);
  if (known.length === 0) return null;
  const lines = known.flatMap(({ pattern }) => (pattern.kind === 'line' ? pattern.elevationM : []));
  return {
    searched: known[Math.floor(known.length / 2)].searched,
    past: {
      years: known.length,
      lines:
        lines.length > 0 ? ([Math.min(...lines), Math.max(...lines)] as [number, number]) : null,
    },
  };
}

/** 查找哪段时间的影像 */
async function plan(request: SnowRequest): Promise<Pick<SnowSource, 'searched' | 'past'> | null> {
  const { period, former } = request;
  if (former) return former;
  switch (period.kind) {
    case 'past':
      return comparePast(request, period.datesMs);
    case 'until':
      return { searched: [period.toMs - LOOK_BACK_MS, period.toMs], past: null };
    case 'latest': {
      const nowMs = Date.now();
      return { searched: [nowMs - LOOK_BACK_MS, nowMs], past: null };
    }
  }
}

/** 雪深不可用时仍画影像中的积雪 */
const depthsOver = (place: SnowRequest, searched: SnowSource['searched']) =>
  loadSnowDepths(place, searched, AbortSignal.timeout(DEPTHS_TIMEOUT_MS)).catch(
    (error: unknown) => {
      console.warn('雪深未能载入', error);
      return null;
    },
  );

async function load(request: SnowRequest) {
  const { period, former, everywhere, keepIn } = request;
  const draft = former && !everywhere && drape(request, former);
  if (draft) self.postMessage({ draft } satisfies SnowReply);
  const planned = await plan(request);
  if (!planned) return null;
  const { searched, past } = planned;
  const search = async () => {
    const depths = former?.depths ?? depthsOver(request, searched);
    const surveys = await survey(request, searched);
    return { surveys, depths: await depths };
  };
  const isLatest = period.kind === 'latest';
  const snow = isLatest && !everywhere ? await latestSnow(request, search, keepIn) : await search();
  if (isLatest && everywhere) await keepRecent(request, snow);
  return drape(request, { ...snow, searched, past });
}

self.onmessage = async ({ data }: MessageEvent<SnowRequest>) => {
  let reply: SnowReply;
  try {
    reply = { snow: await load(data) };
  } catch (error) {
    reply = { error: String(error) };
  }
  const layers = 'snow' in reply && reply.snow ? [...reply.snow.cover, ...reply.snow.fallen] : [];
  const buffers = layers.map(({ buffer }) => buffer);
  self.postMessage(reply, { transfer: buffers });
};
