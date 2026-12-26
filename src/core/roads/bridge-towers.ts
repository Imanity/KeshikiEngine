import type { Point } from '../photometry/pollution-atlas.ts';

/** 悬索桥或斜拉桥的一座桥塔 */
export interface BridgeTower extends Point {
  /** 塔顶离水面或地面的高度，米；没有标注时为 0 */
  heightM: number;
  /** 两条腿离桥中线的距离，米；只有一条腿或不清楚时接近 0 */
  halfWidthM: number;
  /** 不清楚时为 null */
  kind: 'suspension' | 'stayed' | null;
}

const RAD = Math.PI / 180;
const KINDS = [null, 'suspension', 'stayed'] as const;

/** 每行一座：纬度、经度（度）、塔高、半宽（米）、桥型 */
export const packTowers = (towers: BridgeTower[]) =>
  `[\n${towers
    .map(({ latitude, longitude, heightM, halfWidthM, kind }) =>
      JSON.stringify([
        Number((latitude / RAD).toFixed(5)),
        Number((longitude / RAD).toFixed(5)),
        Math.round(heightM),
        Math.round(halfWidthM),
        KINDS.indexOf(kind),
      ]),
    )
    .join(',\n')}\n]\n`;

export const unpackTowers = (rows: number[][]) =>
  rows.map(
    ([latitude, longitude, heightM, halfWidthM, kind]): BridgeTower => ({
      latitude: latitude * RAD,
      longitude: longitude * RAD,
      heightM,
      halfWidthM,
      kind: KINDS[kind],
    }),
  );
