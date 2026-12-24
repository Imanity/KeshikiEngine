import { fromHorizontal } from '../astro/horizontal.ts';
import { rotateInverse } from '../math/mat3.ts';
import { randomizer } from '../math/random.ts';
import type { Vec3 } from '../math/vec3.ts';
import type { CameraSetup } from '../optics/camera.ts';
import type { CameraSettings } from '../photometry/exposure.ts';
import { type Skyline, skylineAltitude } from '../terrain/skyline.ts';
import { cameraLimit } from './camera-limit.ts';
import {
  BELTS,
  beltAreas,
  dimming,
  fluxDensity,
  gazeShare,
  perception,
  REFERENCE_LIMIT,
} from './flux.ts';
import { lookThrough, type NightSample, SAMPLE_MS, type Stream } from './night.ts';
import { angularSpeed, eyeLimit } from './rates.ts';
import { SHOWERS, type Shower } from './showers.ts';

export interface Meteor {
  shower: Shower;
  timeMs: number;
  /** 最亮处的方向，J2000 */
  direction: Vec3;
  /** 最亮处的距离，km */
  distance: number;
  /** 出现时的辐射点，J2000 */
  radiant: Vec3;
  /** 以上两个方向在出现时的地平坐标系中 */
  overhead: { direction: Vec3; radiant: Vec3 };
  /** 最亮时的视星等，已计入消光 */
  magnitude: number;
  /** 一名观测者会看到 */
  seen: boolean;
  /** 相机对准它时能记录下来 */
  recorded: boolean;
}

/**
 * 抽取流星时采用的消光，不高于任何实际条件；多出的消光在抽取之后计入。
 * 因此改变光污染、天气或相机只会增减看得见的流星，不会换成另一批。
 */
const LEAST_EXTINCTION = 0.05;

/** 每种流星雨各用一串随机数，互不影响 */
const seedOf = (seed: number, startMs: number, shower: Shower) =>
  (seed * 7919 + Math.round(startMs / 3_600_000)) * SHOWERS.length + SHOWERS.indexOf(shower);

/** 按累积分布抽取一条高度带 */
function beltPicker(shower: Shower) {
  const areas = beltAreas(shower, LEAST_EXTINCTION);
  const cumulative: number[] = [];
  let total = 0;
  for (const area of areas) {
    total += area;
    cumulative.push(total);
  }
  return { total, pick: (u: number) => BELTS[cumulative.findIndex((sum) => sum > u * total)] };
}

/**
 * 随机生成一夜中出现的流星，按时间排列，只保留肉眼或相机至少其一能看到的。
 * 出现的时刻是泊松过程，位置在 100 km 高处均匀分布，亮度服从指数为 r 的分布。
 */
export function simulateNight(
  samples: NightSample[],
  skyline: Skyline | null,
  camera: CameraSetup,
  settings: CameraSettings,
  seed: number,
): Meteor[] {
  if (samples.length === 0) return [];
  const showers = new Set(samples.flatMap(({ streams }) => streams.map(({ shower }) => shower)));
  const meteors = Array.from(showers).flatMap((shower) => {
    const random = randomizer(seedOf(seed, samples[0].timeMs, shower));
    const belts = beltPicker(shower);
    const gaze = gazeShare(shower);
    const meteors: Meteor[] = [];

    const appear = (sample: NightSample, stream: Stream, timeMs: number) => {
      // 每颗流星总是取用同样多的随机数，之后的流星才不受取舍影响
      const [place, azimuthShare, rarity, luck, chance] = [
        random(),
        random(),
        random(),
        random(),
        random(),
      ];
      const { altitude, sinAltitude, distance } = belts.pick(place);
      const azimuth = azimuthShare * 2 * Math.PI;
      const magnitude =
        REFERENCE_LIMIT +
        Math.log(1 - rarity) / Math.log(shower.r) +
        dimming(sinAltitude, distance, sample.extinction) -
        dimming(sinAltitude, distance, LEAST_EXTINCTION);
      if (skyline && altitude < skylineAltitude(skyline, azimuth)) return;
      const { luminance, passed } = lookThrough(sample, azimuth, altitude);
      const seen = chance < gaze * passed && luck < perception(eyeLimit(luminance) - magnitude);
      const direction = fromHorizontal(azimuth, altitude);
      const speed = angularSpeed(shower, direction, stream.overhead, distance);
      const recorded =
        chance < passed && magnitude < cameraLimit(camera, settings, luminance, speed);
      if (!seen && !recorded) return;
      meteors.push({
        shower,
        timeMs,
        direction: rotateInverse(sample.celestial, direction),
        distance,
        radiant: stream.radiant,
        overhead: { direction, radiant: stream.overhead },
        magnitude,
        seen,
        recorded,
      });
    };

    // 相邻两颗之间的间隔服从指数分布，以期望数量为单位
    const gap = () => -Math.log(1 - random());
    let next = gap();
    for (const sample of samples) {
      const stream = sample.streams.find((candidate) => candidate.shower === shower);
      if (!stream) continue;
      const expected =
        fluxDensity(shower, stream.zhr) *
        stream.overhead[2] *
        belts.total *
        (SAMPLE_MS / 3_600_000);
      for (; next < expected; next += gap())
        appear(sample, stream, sample.timeMs + (next / expected - 0.5) * SAMPLE_MS);
      next -= expected;
    }
    return meteors;
  });
  return meteors.sort((a, b) => a.timeMs - b.timeMs);
}
