import { nameIn } from '../../core/astro/language.ts';
import { stationTrack } from '../../core/astro/station-pass.ts';
import { toWallClock } from '../../core/time/zone.ts';
import type { FrameState } from '../frame.ts';
import type { Annotation } from './annotation.ts';
import { drawTrack, markMoment } from './sky-line.ts';
import type { SkyProjector } from './sky-projector.ts';

const COLOR = '158 240 200';

/** 地平线以上的空间站这一次经过的轨迹 */
const tracksOf = ({ stations, timeMs, site, names }: FrameState) =>
  (names.stations ? stations : []).flatMap(({ station }) => {
    const track = stationTrack(station, timeMs, site);
    return track ? [{ station, track }] : [];
  });

/** 空间站的名称；在地影中看不见时较淡。沿轨迹标出每个整分钟的当地时间 */
export function stationLabels(sky: SkyProjector, frame: FrameState): Annotation[] {
  const labels = (frame.names.stations ? frame.stations : []).flatMap(
    ({ station, celestial, light }): Annotation[] => {
      const { apparent, hidden } = sky.look(celestial);
      const at = !hidden && apparent[2] > 0 && sky.place(apparent);
      if (!at) return [];
      return [
        {
          id: `station:${station.names[0]}`,
          text: nameIn(frame.language, station),
          at,
          gap: 9,
          priority: -30,
          style: { size: 13, weight: 500, color: `rgb(${COLOR} / ${light > 0 ? 95 : 55}%)` },
          object: station,
        },
      ];
    },
  );
  const minutes = tracksOf(frame).flatMap(({ station, track }) =>
    track.minutes.flatMap(({ timeMs, apparent }): Annotation[] => {
      const at = !sky.isHidden(apparent) && sky.place(apparent);
      if (!at) return [];
      return [
        {
          id: `station:${station.names[0]}:${timeMs}`,
          text: toWallClock(timeMs, frame.timeZone).time,
          at,
          gap: 7,
          priority: -9,
          style: { size: 11, color: `rgb(${COLOR} / 80%)` },
          mark: (context, point) => markMoment(context, point, COLOR),
        },
      ];
    }),
  );
  return [...labels, ...minutes];
}

/** 受到日光的部分为实线，在地影中的为虚线 */
export function drawStationTracks(
  context: CanvasRenderingContext2D,
  sky: SkyProjector,
  frame: FrameState,
) {
  for (const { track } of tracksOf(frame)) drawTrack(context, sky, track.points, track.lit, COLOR);
}
