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
import { cloudDepths, cloudRises } from '../weather/cloud-layers.ts';
import { downfall, type Weather } from '../weather/forecast.ts';
import { type Atmosphere, aerosolScaleOf, atmosphereAt, transmittance } from './atmosphere.ts';
import { ambientOf, beamThroughClouds, type Clouds, shadeUnder, shroudUnder } from './clouds.ts';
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
  const { aerosolDepth, visibilityM, rainMmH } = weather;
  const scale = aerosolDepth === null ? 1 : aerosolScaleOf(aerosolDepth, elevationM);
  return atmosphereAt(elevationM, scale, visibilityM ?? undefined, rainMmH ?? 0);
}

/** 天光在水平面上的照度，lx：取四个方位、高度 40° 处的平均亮度，近似半球平均 */
function skylightUnder(sky: SkyConditions): Vec3 {
  const samples = [0, 90, 180, 270].map((azimuth) =>
    skyLuminance(fromHorizontal(azimuth * RAD, 40 * RAD), sky),
  );
  return [0, 1, 2].map(
    (i) => (Math.PI * samples.reduce((sum, sample) => sum + sample[i], 0)) / samples.length,
  ) as Vec3;
}

/** 地面受到的光 */
function computeLighting(sky: SkyConditions, extinction: Vec3): Lighting {
  const beam = ({ direction, magnitude }: LightSource): Vec3 => {
    if (direction[2] <= 0) return [0, 0, 0];
    const passed = sky.clouds ? beamThroughClouds(sky.clouds.cover, direction[2]) : 1;
    const illuminance = passed * magnitudeToIlluminance(magnitude);
    return transmittance(direction[2], extinction).map((t) => t * illuminance) as Vec3;
  };
  return {
    skylight: skylightUnder(sky),
    sunlight: beam(sky.sun),
    moonlight: beam(sky.moon),
  };
}

/** 加上云的天空。云下空气的亮度取决于云透下多少光，因此先按没有这部分亮度算一遍。 */
function overcast(clear: SkyConditions, weather: Weather, { skylight }: Lighting): SkyConditions {
  const { cover } = weather;
  const falling = downfall(weather);
  const depths = cloudDepths(falling);
  const clouds: Clouds = {
    cover,
    rises: cloudRises(clear.elevationM),
    depths,
    shade: shadeUnder(cover, depths),
    skylight,
    shroud: shroudUnder(
      { cover, depths },
      falling,
      clear.sun.direction[2],
      clear.moon.direction[2],
    ),
    ambient: [0, 0, 0],
  };
  const below = skylightUnder({ ...clear, clouds });
  return { ...clear, clouds: { ...clouds, ambient: ambientOf(below) } };
}

/** 某一时刻的天空：天体的位置、大气，以及决定天空亮度的各项条件。 */
export function skyStateAt(
  timeMs: number,
  site: Site,
  skyglow: Skyglow | null,
  weather: Weather | null,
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
  const atmosphere = airAt(elevationM, weather);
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
    clouds: null,
  };
  const clearLighting = computeLighting(clear, atmosphere.extinction);
  const sky = weather ? overcast(clear, weather, clearLighting) : clear;
  return {
    celestial,
    airDensity,
    bodies,
    atmosphere,
    sky,
    earthShadow,
    lighting: weather ? computeLighting(sky, atmosphere.extinction) : clearLighting,
    weather,
  };
}
