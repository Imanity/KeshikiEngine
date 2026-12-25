import {
  type DataArrayTexture,
  DataTexture,
  HalfFloatType,
  RedFormat,
  RGBAFormat,
  RGFormat,
  UnsignedByteType,
  Vector2,
} from 'three';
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
import { replaceTexture, stackTexture } from './array-texture.ts';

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
      FARTHEST_M,
      LOG_RANGE,
      EARTH_RADIUS_M,
    }).map(([name, value]) => [name, value.toExponential(8)]),
  ),
};

const array = () => ({ value: null as DataArrayTexture | null });

export const createTerrainUniforms = () => ({
  surveyed: { value: false },
  bounds: { value: null as DataTexture | null },
  heights: array(),
  normals: array(),
  sky: array(),
  /** 地表的细节与云顶的起伏 */
  detail: { value: null as DataTexture | null },
  levelCenters: createCenters(),
  levelSpacing: { value: 1 },
  latitude: { value: new Vector2() },
  curvature: { value: new Vector2(1, 1) },
  eyeHeight: { value: STANDING.eyeHeightM },
  eyeRadius: { value: EARTH_RADIUS_M },
  bending: { value: bendingOf(STANDING.refraction) },
  highest: { value: 0 },
});

type TerrainUniforms = ReturnType<typeof createTerrainUniforms>;

interface Point {
  latitude: number;
  longitude: number;
}

/** 机位在各级图中的位置，像素 */
export const createCenters = () => ({
  value: Array.from({ length: LEVELS }, () => new Vector2()),
});

export function setCenters(
  { value }: ReturnType<typeof createCenters>,
  windows: MapWindow[],
  { latitude, longitude }: Point,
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
  [...foot, ...top].forEach((altitude, i) => {
    const code = Math.min(2 ** 32 - 1, Math.floor((altitude / Math.PI + 0.5) * 2 ** 32));
    const at = bounds.length + 2 * (i + Math.floor(i / azimuthCount) * azimuthCount);
    packed.set([code >>> 24, (code >>> 16) & 255], at);
    packed.set([(code >>> 8) & 255, code & 255], at + 2 * azimuthCount);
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

export function setLevels(uniforms: TerrainUniforms, levels: GroundLevel[], site: Point) {
  const { heights, normals, sky } = uniforms;
  const stack = <K extends 'heights' | 'normals' | 'sky'>(key: K) => levels.map((l) => l[key]);
  replaceTexture(heights, stackTexture(stack('heights'), LEVEL_SIZE, RedFormat, HalfFloatType));
  replaceTexture(normals, stackTexture(stack('normals'), LEVEL_SIZE, RGFormat, UnsignedByteType));
  replaceTexture(sky, stackTexture(stack('sky'), SKY_SIZE, RGBAFormat, UnsignedByteType));
  setCenters(uniforms.levelCenters, levels, site);
  const { latitude } = site;
  const { primeVertical, meridional } = curvatureRadii(latitude);
  uniforms.levelSpacing.value = levels[0].spacingM;
  uniforms.latitude.value.set(Math.sin(latitude), Math.cos(latitude));
  uniforms.curvature.value.set(primeVertical, meridional);
}

/** 离地多高、光线是否弯曲 */
export function setOutlook(
  uniforms: TerrainUniforms,
  { eyeHeightM, refraction }: Outlook,
  levels: Pick<GroundLevel, 'groundElevationM' | 'highestM'>[],
) {
  const [{ groundElevationM }] = levels;
  uniforms.eyeHeight.value = eyeHeightM;
  uniforms.eyeRadius.value = EARTH_RADIUS_M + groundElevationM + eyeHeightM;
  uniforms.bending.value = bendingOf(refraction);
  uniforms.highest.value = Math.max(...levels.map(({ highestM }) => highestM)) - eyeHeightM;
}

export function disposeTerrain(uniforms: TerrainUniforms) {
  for (const texture of [uniforms.bounds, uniforms.heights, uniforms.normals, uniforms.sky])
    texture.value?.dispose();
}
