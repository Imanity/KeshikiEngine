import { Vector4 } from 'three';
import { ringSlopeVariance } from '../../core/water/rain-rings.ts';
import { createRoughTable, REFRACTIVE_INDEX, ROUGHEST } from '../../core/water/rough-surface.ts';
import {
  createWaves,
  inlandWavenumber,
  SWELL_VARIANCE,
  slopeVariance,
  steadyShare,
  WAVE_COUNT,
} from '../../core/water/waves.ts';
import { weatherAround } from '../../core/weather/cloud-layers.ts';
import type { FrameState } from '../frame.ts';
import { tableTexture } from './map-texture.ts';
import { createCenters } from './terrain-uniforms.ts';

export const WATER_DEFINES = {
  WAVES: WAVE_COUNT,
  ROUGHEST: ROUGHEST.toExponential(8),
  REFRACTIVE_INDEX: REFRACTIVE_INDEX.toExponential(8),
  SWELL_VARIANCE: SWELL_VARIANCE.toExponential(8),
};

/** 离地够高时，眼睛至少高出海面这么多；更低时海面至多与脚下齐平。地形数据中的海岸比实际平缓，涨潮时不至于没入水中，米 */
const LEAST_CLEARANCE_M = 1.5;

export const createWaterUniforms = () => ({
  waterCenters: createCenters(),
  waterKnown: { value: false },
  waves: { value: Array.from({ length: WAVE_COUNT }, () => new Vector4()) },
  waveVariance: { value: 0 },
  ringVariance: { value: 0 },
  inlandWavenumber: { value: 1 },
  roughSurface: { value: tableTexture(createRoughTable()) },
  seaLevel: { value: 0 },
});

type WaterUniforms = ReturnType<typeof createWaterUniforms>;

/** 海面的高度；groundElevationM 为机位地面的海拔 */
export function setSeaLevel(
  uniforms: WaterUniforms,
  tideM: number,
  groundElevationM: number,
  eyeHeightM: number,
) {
  const clearanceM = Math.min(LEAST_CLEARANCE_M, eyeHeightM);
  uniforms.seaLevel.value = Math.min(tideM - groundElevationM - eyeHeightM, -clearanceM);
}

/** 此刻的波浪；快门开启期间的运动使它们变平 */
export function setWaves(
  uniforms: WaterUniforms,
  { wind, weather, site, motionShutterS, animate, now }: FrameState,
) {
  const waves = createWaves(wind.speed, wind.toward);
  // 相机所见的是定格的一张，不随时间流动
  const seconds = animate ? now / 1000 : 0;
  waves.forEach((wave, i) => {
    const turns = (wave.phase - wave.omega * seconds) / (2 * Math.PI);
    uniforms.waves.value[i].set(
      ...wave.k,
      wave.slope * steadyShare(wave, motionShutterS),
      2 * Math.PI * (turns - Math.floor(turns)),
    );
  });
  uniforms.waveVariance.value = slopeVariance(wind.speed) / WAVE_COUNT;
  const rainMmH = weather && weatherAround(weather, site.elevationM).rainMmH;
  uniforms.ringVariance.value = ringSlopeVariance(rainMmH ?? 0);
  uniforms.inlandWavenumber.value = inlandWavenumber(wind.speed);
}
