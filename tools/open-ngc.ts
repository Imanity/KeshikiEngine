import { RAD } from '../src/core/math/vec3.ts';
import { fetchCached } from './fetch-cached.ts';
import { parseTable } from './table.ts';

const SOURCE = 'https://raw.githubusercontent.com/mattiaverga/OpenNGC/master/database_files';

export interface DeepSkyObject {
  /** 目录编号，例如 NGC0224、Mel022 */
  name: string;
  type: string;
  /** J2000，弧度 */
  ra: number;
  dec: number;
  /** 长轴、短轴，角分；未知为 null */
  major: number | null;
  minor: number | null;
  /** 长轴方位角，自北向东，度 */
  positionAngle: number;
  /** V 星等，缺失时用 B 星等 */
  magnitude: number | null;
  visual: number | null;
  messier: number | null;
  commonNames: string[];
}

const sexagesimal = (text: string) => {
  const [d, m, s] = text.replace(/[+-]/, '').split(':').map(Number);
  return (text.startsWith('-') ? -1 : 1) * (d + m / 60 + s / 3600);
};

/** OpenNGC 目录与补遗（昴星团、马头星云等不在 NGC/IC 中的天体），不含重复与不存在的条目 */
export async function loadOpenNgc(): Promise<DeepSkyObject[]> {
  const files = await Promise.all(
    ['NGC.csv', 'addendum.csv'].map((name) => fetchCached(`${SOURCE}/${name}`, name)),
  );
  return files.flatMap((file) => {
    if (!file) throw new Error('OpenNGC 目录不存在');
    return parseTable(file.toString('utf8'), ';')
      .map((row) => {
        const text = (name: string) => row(name).trim();
        const number = (name: string) => (text(name) === '' ? null : Number(text(name)));
        return {
          name: text('Name'),
          type: text('Type'),
          ra: sexagesimal(text('RA')) * 15 * RAD,
          dec: sexagesimal(text('Dec')) * RAD,
          major: number('MajAx'),
          minor: number('MinAx'),
          positionAngle: number('PosAng') ?? 0,
          magnitude: number('V-Mag') ?? number('B-Mag'),
          visual: number('V-Mag'),
          messier: number('M'),
          commonNames: text('Common names').split(',').filter(Boolean),
        };
      })
      .filter(({ type, ra }) => type !== 'Dup' && type !== 'NonEx' && Number.isFinite(ra));
  });
}
