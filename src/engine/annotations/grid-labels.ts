import { ECLIPTIC } from '../../core/astro/ecliptic.ts';
import { toHorizontal } from '../../core/astro/horizontal.ts';
import { rotate, rotateInverse } from '../../core/math/mat3.ts';
import { fromLonLat, RAD, toLonLat, type Vec3 } from '../../core/math/vec3.ts';
import type { GridId } from '../../state/scene.ts';
import type { FrameState } from '../frame.ts';
import { GRID_TINTS, gridSpacing } from '../grid.ts';
import type { Annotation } from './annotation.ts';
import type { SkyProjector } from './sky-projector.ts';

/** 网格数字最后放置，不与天体名称争位置 */
const PRIORITY = 40;
/** 每个方向至多标注的线数 */
const REACH = 8;

interface GridFrame {
  /** 视方向 → 网格中的经纬度 */
  toGrid(apparent: Vec3): [lon: number, lat: number];
  /** 网格中的经纬度 → 视方向 */
  fromGrid(lon: number, lat: number): Vec3;
  formatLongitude(degrees: number): string;
}

const trim = (degrees: number) => `${Number(degrees.toFixed(2))}°`.replace('-', '−');

/** 赤经以时、分表示 */
function rightAscension(degrees: number) {
  const minutes = Math.round(degrees * 4 * 10) / 10;
  const [hours, rest] = [Math.floor(minutes / 60), Number((minutes % 60).toFixed(1))];
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

function gridFrame(id: GridId, sky: SkyProjector, { celestial }: FrameState): GridFrame {
  if (id === 'horizontalGrid')
    return {
      toGrid: toHorizontal,
      fromGrid: (azimuth, altitude) => fromLonLat(Math.PI / 2 - azimuth, altitude),
      formatLongitude: trim,
    };
  const ecliptic = id === 'eclipticGrid';
  return {
    // 只用来挑选靠近画面中心的线，不必计入折射
    toGrid: (apparent) => {
      const j2000 = rotateInverse(celestial, apparent);
      return toLonLat(ecliptic ? rotate(ECLIPTIC, j2000) : j2000);
    },
    fromGrid: (lon, lat) => {
      const direction = fromLonLat(lon, lat);
      return sky.look(ecliptic ? rotateInverse(ECLIPTIC, direction) : direction).apparent;
    },
    formatLongitude: ecliptic ? trim : rightAscension,
  };
}

/** 在最靠近画面中心的一条经线与一条纬线上，标出与其他各线的交点。 */
export function gridLabels(id: GridId, sky: SkyProjector, frame: FrameState): Annotation[] {
  const { toGrid, fromGrid, formatLongitude } = gridFrame(id, sky, frame);
  const spacing = Number((gridSpacing(frame.view.fov) / RAD).toFixed(6)); // 消去换算误差
  const nearest = toGrid(frame.view.forward).map((angle) => Math.round(angle / RAD / spacing));
  const steps = Array.from({ length: 2 * REACH + 1 }, (_, i) => i - REACH);
  const label = (axis: string, text: string, lon: number, lat: number): Annotation[] => {
    const apparent = fromGrid(lon * RAD, lat * RAD);
    const at = !sky.isHidden(apparent) && sky.place(apparent);
    if (!at) return [];
    const style = { size: 11, color: `rgb(${GRID_TINTS[id].join(' ')} / 85%)` };
    return [{ id: `${id}:${axis}:${text}`, text, at, gap: 3, priority: PRIORITY, style }];
  };
  const longitudes = steps
    .map((step) => step * spacing)
    .filter((offset) => offset > -180 && offset <= 180) // 间距大时不绕回同一条经线
    .map((offset) => nearest[0] * spacing + offset);
  const latitudes = steps
    .map((step) => (nearest[1] + step) * spacing)
    .filter((lat) => Math.abs(lat) < 90);
  return [
    ...longitudes.flatMap((lon) =>
      label('lon', formatLongitude((lon + 720) % 360), lon, nearest[1] * spacing),
    ),
    ...latitudes.flatMap((lat) => label('lat', trim(lat), nearest[0] * spacing, lat)),
  ];
}
