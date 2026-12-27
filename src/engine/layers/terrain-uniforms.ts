import {
  type DataArrayTexture,
  DataTexture,
  HalfFloatType,
  RedFormat,
  RGBAFormat,
  RGFormat,
  UnsignedByteType,
  Vector2,
  Vector4,
} from 'three';
import { type NearbyPatch, PATCH_FADE_M, patchAround } from '../../core/terrain/foreground.ts';
import { curvatureRadii } from '../../core/terrain/geodesy.ts';
import {
  type GroundLevel,
  LEVEL_REACH,
  LEVEL_SIZE,
  LEVELS,
  NEAREST_ZOOM,
  SKY_SIZE,
} from '../../core/terrain/ground-levels.ts';
import { type MapWindow, toPixel, worldSize } from '../../core/terrain/mercator.ts';
import { SEASON_MAPS } from '../../core/terrain/season-colors.ts';
import {
  bendingOf,
  EARTH_RADIUS_M,
  FARTHEST_M,
  LOG_RANGE,
  NEAREST_M,
  type Outlook,
  RELIEF_ROWS,
  type Skyline,
  STANDING,
} from '../../core/terrain/skyline.ts';
import type { Vantage } from '../frame.ts';
import { createArrayTexture, replaceTexture, setLayers, stackTexture } from './array-texture.ts';

/** shaders/terrain.glsl 所需的常数；指数形式一定是合法的浮点字面量 */
export const TERRAIN_DEFINES = {
  LEVELS,
  RELIEF_ROWS,
  ...Object.fromEntries(
    Object.entries({
      LEVEL_SIZE,
      LEVEL_REACH,
      PIXELS_PER_RADIAN: worldSize(NEAREST_ZOOM) / (2 * Math.PI),
      NEAREST_M,
      PATCH_FADE_M,
      FARTHEST_M,
      LOG_RANGE,
      EARTH_RADIUS_M,
    }).map(([name, value]) => [name, value.toExponential(8)]),
  ),
};

/** 东边在西边以西，表示没有 */
const NO_PATCH: NearbyPatch = [0, 0, -1, -1];

const array = () => ({ value: null as DataArrayTexture | null });

export const createTerrainUniforms = () => ({
  surveyed: { value: false },
  bounds: { value: null as DataTexture | null },
  heights: array(),
  normals: array(),
  /** 天空矢量，其后几层为当季的颜色，见 season-uniforms.ts：WebGL 只保证 16 个纹理可用 */
  sky: {
    value: createArrayTexture(
      new Uint8Array(4 * SKY_SIZE ** 2 * (LEVELS + SEASON_MAPS)),
      SKY_SIZE,
      LEVELS + SEASON_MAPS,
      RGBAFormat,
      UnsignedByteType,
    ),
  },
  /** 地表的细节与云顶的起伏 */
  detail: { value: null as DataTexture | null },
  levelCenters: createCenters(),
  levelSpacing: { value: 1 },
  latitude: { value: new Vector2() },
  curvature: { value: new Vector2(1, 1) },
  eyeHeight: { value: STANDING.eyeHeightM },
  eyeLevel: { value: STANDING.eyeHeightM },
  eyeRadius: { value: EARTH_RADIUS_M },
  surveyedPatch: { value: new Vector4(...NO_PATCH) },
  bending: { value: bendingOf(STANDING.refraction) },
  highest: { value: 0 },
});

type TerrainUniforms = ReturnType<typeof createTerrainUniforms>;

/** 机位在各级图中的位置，像素 */
export const createCenters = (count = LEVELS) => ({
  value: Array.from({ length: count }, () => new Vector2()),
});

export function setCenters(
  { value }: ReturnType<typeof createCenters>,
  windows: MapWindow[],
  { latitude, longitude }: Pick<Vantage, 'latitude' | 'longitude'>,
) {
  windows.forEach(({ zoom, left, top }, i) => {
    const [x, y] = toPixel(latitude, longitude, zoom);
    value[i].set(x - left, y - top);
  });
}

/**
 * 前 RELIEF_ROWS 行为地面距离的范围；其后每两行为一组视高度，依次是最近的地面与天际线，
 * 合为 32 位，高位在前。放进同一个纹理，以免超出数量限制。
 */
function packSkyline({ bounds, foot, top, azimuthCount }: Skyline) {
  const packed = new Uint8Array(bounds.length + 4 * 2 * azimuthCount);
  packed.set(bounds);
  [foot, top].forEach((altitudes, group) => {
    const start = bounds.length + 4 * group * azimuthCount;
    altitudes.forEach((altitude, i) => {
      const code = Math.min(2 ** 32 - 1, Math.floor((altitude / Math.PI + 0.5) * 2 ** 32));
      const [high, low] = [start + 2 * i, start + 2 * (i + azimuthCount)];
      packed[high] = code >>> 24;
      packed[high + 1] = code >>> 16;
      packed[low] = code >>> 8;
      packed[low + 1] = code;
    });
  });
  return packed;
}

export function setSkyline(uniforms: TerrainUniforms, skyline: Skyline) {
  const { azimuthCount } = skyline;
  const texture = new DataTexture(packSkyline(skyline), azimuthCount, RELIEF_ROWS + 4, RGFormat);
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  replaceTexture(uniforms.bounds, texture);
}

export function setLevels(uniforms: TerrainUniforms, levels: GroundLevel[]) {
  const { heights, normals, sky } = uniforms;
  const stack = <K extends 'heights' | 'normals' | 'sky'>(key: K) => levels.map((l) => l[key]);
  replaceTexture(heights, stackTexture(stack('heights'), LEVEL_SIZE, RedFormat, HalfFloatType));
  replaceTexture(normals, stackTexture(stack('normals'), LEVEL_SIZE, RGFormat, UnsignedByteType));
  setLayers(sky.value, 0, stack('sky'));
  uniforms.levelSpacing.value = levels[0].spacingM;
}

/** 站在哪里、离地多高、光线是否弯曲 */
export function setVantage(
  uniforms: TerrainUniforms,
  vantage: Vantage,
  { eyeHeightM, refraction }: Outlook,
  levels: Omit<GroundLevel, 'heights' | 'normals' | 'sky'>[],
) {
  const { latitude, eyeLevelM } = vantage;
  setCenters(uniforms.levelCenters, levels, vantage);
  const { primeVertical, meridional } = curvatureRadii(latitude);
  uniforms.latitude.value.set(Math.sin(latitude), Math.cos(latitude));
  uniforms.curvature.value.set(primeVertical, meridional);
  uniforms.eyeHeight.value = eyeHeightM;
  uniforms.eyeLevel.value = eyeLevelM;
  uniforms.eyeRadius.value = EARTH_RADIUS_M + levels[0].groundElevationM + eyeLevelM;
  uniforms.surveyedPatch.value.set(...(patchAround(levels[0].patches, vantage) ?? NO_PATCH));
  uniforms.bending.value = bendingOf(refraction);
  uniforms.highest.value = Math.max(...levels.map(({ highestM }) => highestM)) - eyeLevelM;
}

export function disposeTerrain(uniforms: TerrainUniforms) {
  for (const texture of [uniforms.bounds, uniforms.heights, uniforms.normals, uniforms.sky])
    texture.value?.dispose();
}
