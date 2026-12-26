import {
  BODY_IDS,
  type BodyId,
  type BodyState,
  celestialToHorizontal,
  computeBodies,
} from '../astro/ephemeris.ts';
import { fromHorizontal, type Site } from '../astro/horizontal.ts';
import { airDensityAt, applyRefraction } from '../astro/refraction.ts';
import { rotate } from '../math/mat3.ts';
import { RAD, type Vec3 } from '../math/vec3.ts';
import { cloudsFrom, weatherAround } from '../weather/cloud-layers.ts';
import type { Weather } from '../weather/forecast.ts';
import {
  type Atmosphere,
  atmosphereAt,
  forwardGlow,
  particlesOf,
  transmittance,
} from './atmosphere.ts';
import {
  ambientOf,
  beamThroughClouds,
  type Clouds,
  lampsThrough,
  shadeUnder,
  shroudUnder,
} from './clouds.ts';
import type { Skyglow } from './light-pollution.ts';
import { type MoonShadow, moonShadowAt } from './moon-shadow.ts';
import { earthShadowNear, type Remnant, remnantOfMoon, remnantOfSun } from './remnant.ts';
import { type LightSource, type SkyConditions, skyLuminance } from './sky-brightness.ts';
import { magnitudeToIlluminance } from './units.ts';

export interface SkyBody extends BodyState {
  id: BodyId;
  /** 地平坐标系中的视方向，含大气折射 */
  apparent: Vec3;
  /** 正被食的太阳或月亮剩下的部分；其余时候为 null */
  remnant: Remnant | null;
}

/** 照亮地面的三种光，线性 RGB，lx */
export interface Lighting {
  /** 天空漫射光在水平面上的照度 */
  skylight: Vec3;
  /** 垂直于光线方向的照度 */
  sunlight: Vec3;
  moonlight: Vec3;
}

export type SkyState = ReturnType<typeof skyStateAt>;

function airAt(elevationM: number, weather: Weather | null): Atmosphere {
  if (!weather) return atmosphereAt(elevationM);
  const { groundM, aerosolDepth, dustShare, visibilityM, rainMmH } = weather;
  const particles =
    aerosolDepth === null ? undefined : particlesOf(aerosolDepth, dustShare, groundM ?? elevationM);
  return atmosphereAt(elevationM, particles, visibilityM ?? undefined, rainMmH ?? 0);
}

/** 日光或月光在此处的照度，lx，尚未计入大气的消光；落到地平线以下时为 0 */
function beamOf(sky: SkyConditions, { direction, magnitude }: LightSource) {
  if (direction[2] <= 0) return 0;
  const passed = sky.clouds ? beamThroughClouds(sky.clouds, direction[2]) : 1;
  return passed * magnitudeToIlluminance(magnitude);
}

/**
 * 天光在水平面上的照度，lx：取四个方位、高度 40° 处的平均亮度，近似半球平均。
 * 沙尘在日月四周造成的光晕太窄，取样时可能恰好落在其中，因此另算。
 */
function skylightUnder(sky: SkyConditions, air: Atmosphere): Vec3 {
  const samples = [0, 90, 180, 270].map((azimuth) =>
    skyLuminance(fromHorizontal(azimuth * RAD, 40 * RAD), sky, true),
  );
  const glows = [sky.sun, sky.moon].map((source) => {
    const illuminance = beamOf(sky, source) * Math.max(0, source.direction[2]);
    return forwardGlow(source.direction[2], air).map((share) => share * illuminance);
  });
  return [0, 1, 2].map(
    (i) =>
      (Math.PI * samples.reduce((sum, sample) => sum + sample[i], 0)) / samples.length +
      glows[0][i] +
      glows[1][i],
  ) as Vec3;
}

/** 地面受到的光 */
function computeLighting(sky: SkyConditions, air: Atmosphere): Lighting {
  const beam = (source: LightSource) =>
    transmittance(source.direction[2], air.extinction).map((t) => t * beamOf(sky, source)) as Vec3;
  return {
    skylight: skylightUnder(sky, air),
    sunlight: beam(sky.sun),
    moonlight: beam(sky.moon),
  };
}

/** 加上云的天空。云下空气的亮度取决于云透下多少光，因此先按没有这部分亮度算一遍。 */
function overcast(
  clear: SkyConditions,
  air: Atmosphere,
  weather: Weather,
  { skylight }: Lighting,
): SkyConditions {
  const { falling, ...view } = cloudsFrom(weather, clear.elevationM);
  const clouds: Clouds = {
    ...view,
    shade: shadeUnder(view.cover, view.depths),
    skylight,
    shroud: shroudUnder(view, falling, clear.sun.direction[2], clear.moon.direction[2]),
    ambient: [0, 0, 0],
    lampsPassed: lampsThrough(view),
  };
  const below = skylightUnder({ ...clear, clouds }, air);
  return { ...clear, clouds: { ...clouds, ambient: ambientOf(below) } };
}

/** 天体的光穿过大气之后 */
const dimmed = (light: Vec3, direction: Vec3, { extinction }: Atmosphere) => {
  const passed = transmittance(direction[2], extinction);
  return light.map((channel, i) => channel * passed[i]) as Vec3;
};

/** 某一时刻的天空：天体的位置、大气，以及决定天空亮度的各项条件。 */
export function skyStateAt(
  timeMs: number,
  site: Site,
  skyglow: Skyglow | null,
  weather: Weather | null,
  /** 某方向上极光在大气以外的平均亮度，cd/m² */
  aurora?: (direction: Vec3) => Vec3,
  solarFluxSfu?: number,
) {
  const { elevationM } = site;
  const celestial = celestialToHorizontal(timeMs, site);
  const airDensity = airDensityAt(site);
  const states = computeBodies(timeMs, site);
  const { Sun: sun, Moon: moon } = states;
  const moonShadow: MoonShadow | null = moonShadowAt(sun, moon, celestial);
  const earthShadow = earthShadowNear(timeMs, moon);
  const remnants: Partial<Record<BodyId, Remnant | null>> = {
    Sun: moonShadow && remnantOfSun(moonShadow, sun, moon),
    Moon:
      earthShadow &&
      remnantOfMoon({ ...earthShadow, offset: rotate(celestial, earthShadow.offset) }, moon),
  };
  const bodies = Object.fromEntries(
    BODY_IDS.map((id): [BodyId, SkyBody] => {
      const apparent = applyRefraction(rotate(celestial, states[id].direction), airDensity);
      return [id, { id, ...states[id], apparent, remnant: remnants[id] ?? null }];
    }),
  ) as Record<BodyId, SkyBody>;
  const nearby = weather && weatherAround(weather, elevationM);
  const atmosphere = airAt(elevationM, nearby);
  const source = ({ apparent, magnitude, remnant }: SkyBody) => ({
    direction: apparent,
    magnitude: remnant ? magnitude - 2.5 * Math.log10(remnant.light) : magnitude,
  });
  const clear: SkyConditions = {
    ...atmosphere,
    elevationM,
    sun: source(bodies.Sun),
    moon: source(bodies.Moon),
    moonShadow,
    skyglow,
    solarFluxSfu,
    aurora: aurora && ((direction) => dimmed(aurora(direction), direction, atmosphere)),
    clouds: null,
  };
  const clearLighting = computeLighting(clear, atmosphere);
  const sky = nearby ? overcast(clear, atmosphere, nearby, clearLighting) : clear;
  return {
    celestial,
    airDensity,
    bodies,
    atmosphere,
    sky,
    earthShadow,
    lighting: nearby ? computeLighting(sky, atmosphere) : clearLighting,
    weather,
  };
}
