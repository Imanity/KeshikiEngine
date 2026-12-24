import tzLookup from '@photostructure/tz-lookup';
import { RAD } from '../math/vec3.ts';

export interface WallClock {
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm */
  time: string;
}

/** 机位所在时区。中国各地的官方时间都是北京时间，因此新疆不使用 IANA 的 UTC+6。 */
export function timeZoneAt(latitude: number, longitude: number) {
  const zone = tzLookup(latitude / RAD, longitude / RAD);
  return zone === 'Asia/Urumqi' ? 'Asia/Shanghai' : zone;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** 当地钟面读数，按 UTC 编码成毫秒，便于加减。 */
function wallClockMs(timeMs: number, timeZone: string) {
  const parts = Object.fromEntries(
    formatterFor(timeZone)
      .formatToParts(timeMs)
      .map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    ((timeMs % 1000) + 1000) % 1000,
  );
}

/** 当地时间与 UTC 之差，毫秒。 */
export const zoneOffsetMs = (timeMs: number, timeZone: string) =>
  wallClockMs(timeMs, timeZone) - timeMs;

export function toWallClock(timeMs: number, timeZone: string): WallClock {
  const [date, time] = new Date(wallClockMs(timeMs, timeZone)).toISOString().split('T');
  return { date, time: time.slice(0, 5) };
}

/** 当地钟面时间 → UTC 毫秒。夏令时切换时不存在的时刻顺延。 */
export function fromWallClock({ date, time }: WallClock, timeZone: string) {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const guess = wall - zoneOffsetMs(wall, timeZone);
  return wall - zoneOffsetMs(guess, timeZone);
}

/** 所在「夜晚」的起点：当地正午。凌晨属于前一天的夜晚。 */
export function nightStart(timeMs: number, timeZone: string) {
  const { date } = toWallClock(timeMs - 12 * 3_600_000, timeZone);
  return fromWallClock({ date, time: '12:00' }, timeZone);
}

/** 例如 UTC+8、UTC+5:30 */
export function formatOffset(timeMs: number, timeZone: string) {
  const minutes = Math.round(zoneOffsetMs(timeMs, timeZone) / 60_000);
  const [hours, rest] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
  return `UTC${minutes < 0 ? '−' : '+'}${hours}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`;
}

/** 当地时间，0–24 时 */
export const localHourAt = (timeMs: number, timeZone: string) =>
  ((timeMs + zoneOffsetMs(timeMs, timeZone)) / 3_600_000) % 24;
