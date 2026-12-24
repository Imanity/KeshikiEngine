import {
  ecfToLookAngles,
  eciToEcf,
  gstime,
  jday,
  json2satrec,
  type OMMJsonObject,
  propagate,
  type SatRec,
  shadowFraction,
  sunPos,
} from 'satellite.js';
import { rotateInverse } from '../math/mat3.ts';
import { angleBetween, RAD, type Vec3 } from '../math/vec3.ts';
import { lambertPhase } from '../photometry/discs.ts';
import { bodyDirection, celestialToHorizontal, KM_PER_AU } from './ephemeris.ts';
import { fromHorizontal, type Site } from './horizontal.ts';
import type { SkyObject } from './sky-object.ts';

/**
 * 有人驻守的空间站。standardMagnitude 为相距 1000 km、照亮一半时的星等：
 * 国际空间站取观测者通用的 −1.8；天宫没有这样的数据，由条件最好时约 −2.2 等推算。
 */
const STATIONS = [
  {
    noradId: 25544,
    names: ['国际空间站', 'ISS', '国際宇宙ステーション', 'ZARYA'],
    translations: { en: 'ISS', ja: '国際宇宙ステーション' },
    standardMagnitude: -1.8,
  },
  {
    noradId: 48274,
    names: ['天宫空间站', '天宫', 'Tiangong', 'CSS', '天宮', 'TIANHE'],
    translations: { en: 'Tiangong', ja: '天宮' },
    standardMagnitude: 0.5,
  },
];

const HOUR_MS = 3_600_000;
/** 空间站时常变轨，根数只在历元前后这么久内使用 */
export const ORBIT_LIFETIME_MS = 72 * HOUR_MS;
/** 离历元超过这么久，时刻可能差出一分钟以上 */
export const ORBIT_FRESH_MS = 24 * HOUR_MS;

export interface Station extends SkyObject {
  orbit: SatRec;
  /** 轨道根数的历元，UTC 毫秒 */
  epochMs: number;
  standardMagnitude: number;
}

export const isStation = (object: SkyObject): object is Station => object.kind === '空间站';

export interface StationLook {
  /** 地平坐标系中的真方向，不含折射 */
  direction: Vec3;
  rangeKm: number;
  /** 受到的日光，1 为没有进入地影 */
  light: number;
}

/** 某处此刻看空间站的方向；离根数的历元太久时为 null */
export function lookAt(
  { orbit, epochMs }: Station,
  timeMs: number,
  { latitude, longitude, elevationM }: Site,
): StationLook | null {
  if (Math.abs(timeMs - epochMs) > ORBIT_LIFETIME_MS) return null;
  const date = new Date(timeMs);
  const position = propagate(orbit, date)?.position;
  if (!position) return null;
  const observer = { latitude, longitude, height: elevationM / 1000 };
  const { azimuth, elevation, rangeSat } = ecfToLookAngles(
    observer,
    eciToEcf(position, gstime(date)),
  );
  return {
    direction: fromHorizontal(azimuth, elevation),
    rangeKm: rangeSat,
    light: 1 - shadowFraction(sunPos(jday(date)).rsun, position),
  };
}

export interface StationState extends StationLook {
  /** J2000 */
  celestial: Vec3;
  /** 按漫反射的球估计；在地影中为 Infinity */
  magnitude: number;
}

export function stationState(station: Station, timeMs: number, site: Site): StationState | null {
  const look = lookAt(station, timeMs, site);
  if (!look) return null;
  const celestial = rotateInverse(celestialToHorizontal(timeMs, site), look.direction);
  const phase = Math.PI - angleBetween(celestial, bodyDirection('Sun', timeMs, site).direction);
  // lambertPhase 在照亮一半时为 1/π
  const brightness = look.light * Math.PI * lambertPhase(phase) * (1000 / look.rangeKm) ** 2;
  return {
    ...look,
    celestial,
    magnitude: station.standardMagnitude - 2.5 * Math.log10(brightness),
  };
}

/** 历元没有注明时区，按约定为 UTC */
const epochOf = ({ EPOCH }: OMMJsonObject) => Date.parse(`${EPOCH.replace(/Z$/, '')}Z`);

/** CelesTrak 的轨道根数（OMM，JSON 格式）→ 其中的空间站 */
export function parseStations(text: string): Station[] {
  const elements = JSON.parse(text) as OMMJsonObject[];
  return STATIONS.flatMap(({ noradId, ...identity }) => {
    const found = elements.find(({ NORAD_CAT_ID }) => Number(NORAD_CAT_ID) === noradId);
    if (!found) return [];
    const station: Station = {
      ...identity,
      kind: '空间站',
      magnitude: null,
      size: null,
      fov: 60 * RAD,
      orbit: json2satrec(found),
      epochMs: epochOf(found),
      sight: (timeMs, site) => {
        const state = stationState(station, timeMs, site);
        return (
          state && {
            direction: state.celestial,
            magnitude: Number.isFinite(state.magnitude) ? state.magnitude : null,
            distanceAu: state.rangeKm / KM_PER_AU,
            angularRadius: 0,
          }
        );
      },
    };
    return [station];
  });
}
