import { LEVEL_REACH } from '../core/terrain/ground-levels.ts';
import { analyseSnow, completeSnow, REGION_RADIUS_M, soften } from '../core/terrain/snow-line.ts';
import {
  alignSurvey,
  drapeSnow,
  isSeen,
  UNSEEN,
  visibleCells,
} from '../core/terrain/snow-survey.ts';
import type { Snow, SnowReply, SnowRequest, SnowSource } from './snow.ts';
import { surveySnow } from './snow-scenes.ts';
import { keepRecent, latestSurveys } from './snow-store.ts';

const DAY_MS = 86_400_000;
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

/** 由积雪图推算没看清的部分，并铺到地形上。 */
function drape({ skyline, levels, ...place }: SnowRequest, source: SnowSource): Snow | null {
  const { surveys } = source;
  const regionIndex = regionOf(levels);
  const grounds = levels.map((level, i) => {
    if (!surveys[i]) return new Uint8Array(level.size ** 2);
    const ground = alignSurvey(surveys[i], level);
    if (i >= regionIndex) return ground;
    // 近处眼下看不见的地方没有细看，由较粗的一级代替
    const coarser = alignSurvey(surveys[regionIndex], level);
    return ground.map((state, cell) => (isSeen(state) ? state : coarser[cell]));
  });
  const around = markRegion(levels[regionIndex], new Uint8Array(grounds[regionIndex].length));
  const region = analyseSnow(
    levels[regionIndex],
    grounds[regionIndex].map((state, i) => (around[i] ? state : UNSEEN)),
  );
  if (!region) return null;
  const maps = levels.map((window, i) => {
    // 近处沿用周围的规律；远处自成一体，看清的太少时才借用
    const { model } = (i > regionIndex && analyseSnow(window, grounds[i])) || region;
    return { window, cover: completeSnow(window, grounds[i], model) };
  });
  const { pattern, share } = region;
  const { fromMs, toMs } = surveys[regionIndex];
  return {
    cover: maps.map(({ window, cover }) => soften(cover, window.size)),
    windows: levels.map(({ zoom, left, top, size }) => ({ zoom, left, top, size })),
    relief: drapeSnow(skyline, place, maps),
    pattern,
    share,
    fromMs,
    toMs,
    source,
  };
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
async function plan(request: SnowRequest): Promise<Omit<SnowSource, 'surveys'> | null> {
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

async function load(request: SnowRequest) {
  const { period, former, everywhere, keepIn } = request;
  const draft = former && !everywhere && drape(request, former);
  if (draft) self.postMessage({ draft } satisfies SnowReply);
  const planned = await plan(request);
  if (!planned) return null;
  const { searched, past } = planned;
  const search = () => survey(request, searched);
  const surveys =
    period.kind === 'latest' && !everywhere
      ? await latestSurveys(request, search, keepIn)
      : await search();
  if (period.kind === 'latest' && everywhere) await keepRecent(request, surveys);
  return drape(request, { surveys, searched, past });
}

self.onmessage = async ({ data }: MessageEvent<SnowRequest>) => {
  let reply: SnowReply;
  try {
    reply = { snow: await load(data) };
  } catch (error) {
    reply = { error: String(error) };
  }
  const buffers = 'snow' in reply && reply.snow ? reply.snow.cover.map(({ buffer }) => buffer) : [];
  self.postMessage(reply, { transfer: buffers });
};
