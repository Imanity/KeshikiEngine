import { type DailyPath, dailyPath } from '../../core/astro/daily-path.ts';
import type { Site } from '../../core/astro/horizontal.ts';
import { toWallClock } from '../../core/time/zone.ts';
import type { FrameState } from '../frame.ts';
import type { Annotation } from './annotation.ts';
import { drawTrack, markMoment } from './sky-line.ts';
import type { SkyProjector } from './sky-projector.ts';

const COLORS = { Sun: '255 206 122', Moon: '168 206 255' };
const DAY_MS = 86_400_000;

interface Shown {
  site: Site;
  timeZone: string;
  path: DailyPath;
}

const sameSite = (a: Site, b: Site) =>
  a.latitude === b.latitude &&
  a.longitude === b.longitude &&
  a.elevationM === b.elevationM &&
  a.refraction === b.refraction;

/** 与拍摄日期不在同一天的，注明相差几天 */
function dayMark(date: string, today: string) {
  const days = (Date.parse(date) - Date.parse(today)) / DAY_MS;
  return days === 0 ? '' : days > 0 ? ` +${days}` : ` −${-days}`;
}

/** 太阳或月亮这一次出没的轨迹，与沿途的当地时间 */
export class DailyPaths {
  private shown: Shown | null = null;

  constructor(private readonly id: 'Sun' | 'Moon') {}

  readonly labels = (sky: SkyProjector, frame: FrameState): Annotation[] => {
    const color = COLORS[this.id];
    const today = toWallClock(frame.timeMs, frame.timeZone).date;
    return this.at(frame).path.hours.flatMap(({ apparent, date, time, timeMs }) => {
      const hidden = sky.isHidden(apparent);
      const at = (!hidden || frame.hiddenHours) && sky.place(apparent);
      if (!at) return [];
      return [
        {
          id: `path${this.id}:${timeMs}`,
          text: time + dayMark(date, today),
          at,
          gap: 7,
          priority: -10,
          style: { size: 12, color: `rgb(${color} / ${hidden ? 55 : 92}%)` },
          mark: (context, point) => markMoment(context, point, color),
        },
      ];
    });
  };

  draw(context: CanvasRenderingContext2D, sky: SkyProjector, frame: FrameState) {
    const { points } = this.at(frame).path;
    context.save();
    this.clipDisc(context, sky, frame);
    drawTrack(context, sky, points, [points], COLORS[this.id]);
    context.restore();
  }

  /** 长焦下看得清圆面时，不让线从上面穿过 */
  private clipDisc(context: CanvasRenderingContext2D, sky: SkyProjector, { bodies }: FrameState) {
    const { apparent, angularRadius } = bodies[this.id];
    const at = sky.toScreen(apparent);
    if (!at) return;
    context.beginPath();
    context.rect(0, 0, sky.width, sky.height);
    context.arc(...at, angularRadius / sky.pixelAngle, 0, 2 * Math.PI);
    context.clip('evenodd');
  }

  private at({ site, timeZone, timeMs }: FrameState): Shown {
    const { shown } = this;
    if (shown && shown.timeZone === timeZone && sameSite(shown.site, site)) {
      const [from, to] = shown.path.validFor;
      if (timeMs >= from && timeMs < to) return shown;
    }
    this.shown = { site, timeZone, path: dailyPath(this.id, timeMs, site, timeZone) };
    return this.shown;
  }
}
