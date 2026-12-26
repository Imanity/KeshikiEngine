import { Vector2, Vector4 } from 'three';
import { ringSlopeVariance } from '../../core/water/rain-rings.ts';
import { createRoughTable, REFRACTIVE_INDEX, ROUGHEST } from '../../core/water/rough-surface.ts';
import { createSwell, SWELL_COUNT } from '../../core/water/swell.ts';
import {
  CALM_SEA_VARIANCE,
  createWaves,
  inlandWavenumber,
  slopeVariance,
  steadyShare,
  varianceOf,
  WAVE_COUNT,
  type Wave,
} from '../../core/water/waves.ts';
import {
  breaks,
  foamLevel,
  lastingShare,
  THICK,
  THIN_ALBEDO,
  whitecapCover,
} from '../../core/water/whitecaps.ts';
import { weatherAround } from '../../core/weather/cloud-layers.ts';
import type { FrameState } from '../frame.ts';
import { tableTexture } from './map-texture.ts';
import { createCenters } from './terrain-uniforms.ts';

export const WATER_DEFINES = {
  WAVES: WAVE_COUNT,
  ROUGHEST: ROUGHEST.toExponential(8),
  REFRACTIVE_INDEX: REFRACTIVE_INDEX.toExponential(8),
  SWELLS: SWELL_COUNT,
  THICK_ALBEDO: THICK.albedo.toExponential(8),
  THIN_ALBEDO: THIN_ALBEDO.toExponential(8),
};

/** 离地够高时，眼睛至少高出海面这么多；更低时海面至多与脚下齐平。地形数据中的海岸比实际平缓，涨潮时不至于没入水中，米 */
const LEAST_CLEARANCE_M = 1.5;

export const createWaterUniforms = () => ({
  waterCenters: createCenters(),
  waterKnown: { value: false },
  waves: { value: Array.from({ length: WAVE_COUNT }, () => new Vector4()) },
  waveVariance: { value: 0 },
  swellWaves: { value: Array.from({ length: SWELL_COUNT }, () => new Vector4()) },
  swellVariance: { value: 0 },
  calmVariance: { value: CALM_SEA_VARIANCE },
  foamLevels: { value: new Vector2() },
  foamLasting: { value: 1 },
  breakers: { value: 0 },
  ringVariance: { value: 0 },
  inlandWavenumber: { value: 1 },
  roughSurface: { value: tableTexture(createRoughTable()) },
  seaLevel: { value: 0 },
});

type WaterUniforms = ReturnType<typeof createWaterUniforms>;

/** 海面的高度；eyeElevationM 为眼睛的海拔 */
export function setSeaLevel(
  uniforms: WaterUniforms,
  tideM: number,
  eyeElevationM: number,
  eyeHeightM: number,
) {
  const clearanceM = Math.min(LEAST_CLEARANCE_M, eyeHeightM);
  uniforms.seaLevel.value = Math.min(tideM - eyeElevationM, -clearanceM);
}

const NO_SWELL = { heightM: 0, periodS: 10, toward: 0 };

/** 此刻的波浪；快门开启期间的运动使它们变平 */
export function setWaves(
  uniforms: WaterUniforms,
  { wind, swell, weather, site, motionShutterS, animate, now }: FrameState,
) {
  // 相机所见的是定格的一张，不随时间流动
  const seconds = animate ? now / 1000 : 0;
  const place = (waves: Wave[], targets: Vector4[]) =>
    waves.forEach((wave, i) => {
      const turns = (wave.phase - wave.omega * seconds) / (2 * Math.PI);
      targets[i].set(
        ...wave.k,
        wave.slope * steadyShare(wave, motionShutterS),
        2 * Math.PI * (turns - Math.floor(turns)),
      );
    });
  const waves = createWaves(wind.speed, wind.toward);
  place(waves, uniforms.waves.value);
  uniforms.waveVariance.value = slopeVariance(wind.speed) / WAVE_COUNT;

  const swells = createSwell(swell ?? NO_SWELL);
  const variance = varianceOf(swells);
  place(swells, uniforms.swellWaves.value);
  uniforms.swellVariance.value = variance / SWELL_COUNT;
  uniforms.calmVariance.value = Math.max(0, CALM_SEA_VARIANCE - variance);

  const cover = whitecapCover(wind.speed);
  uniforms.breakers.value = cover ? waves.filter(({ k }) => breaks(k)).length : 0;
  uniforms.foamLevels.value.set(foamLevel(cover), foamLevel(THICK.share * cover));
  uniforms.foamLasting.value = lastingShare(motionShutterS);

  const rainMmH = weather && weatherAround(weather, site.elevationM).rainMmH;
  uniforms.ringVariance.value = ringSlopeVariance(rainMmH ?? 0);
  uniforms.inlandWavenumber.value = inlandWavenumber(wind.speed);
}
