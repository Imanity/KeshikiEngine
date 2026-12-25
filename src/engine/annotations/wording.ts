import type { Language, Translated } from '../../core/astro/language.ts';

/** 天体名称以外的标注文字 */
interface Wording {
  /** 自北向东，每 45° 一个 */
  compass: string[];
  anticenter: string;
  galacticPlane: string;
  /** 只标出可能的位置，须写明未必出现 */
  rainbow: string;
  halo: Record<'Sun' | 'Moon', string>;
  belowHorizon: string;
  behindMountain: string;
  /** 没有名称的建筑为 null */
  behindBuilding(name: string | null): string;
}

export const WORDING: Record<Language, Wording> = {
  zh: {
    compass: ['北', '东北', '东', '东南', '南', '西南', '西', '西北'],
    anticenter: '反银心',
    galacticPlane: '银道',
    rainbow: '彩虹（若出现）',
    halo: { Sun: '日晕（若出现）', Moon: '月晕（若出现）' },
    belowHorizon: '（地平线下）',
    behindMountain: '（被山遮挡）',
    behindBuilding: (name) => `（被${name ?? '建筑'}遮挡）`,
  },
  en: {
    compass: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    anticenter: 'Galactic Anticenter',
    galacticPlane: 'Galactic Plane',
    rainbow: 'Rainbow, if any',
    halo: { Sun: '22° halo, if any', Moon: '22° lunar halo, if any' },
    belowHorizon: ' (below horizon)',
    behindMountain: ' (behind mountains)',
    behindBuilding: (name) => ` (behind ${name ?? 'a building'})`,
  },
  ja: {
    compass: ['北', '北東', '東', '南東', '南', '南西', '西', '北西'],
    anticenter: '銀河系反中心',
    galacticPlane: '銀河面',
    rainbow: '虹（現れた場合）',
    halo: { Sun: '日暈（現れた場合）', Moon: '月暈（現れた場合）' },
    belowHorizon: '（地平線の下）',
    behindMountain: '（山に隠れている）',
    behindBuilding: (name) => `（${name ?? '建物'}に隠れている）`,
  },
};

const LATIN = '"Segoe UI Variable"';
const FALLBACK = 'system-ui, sans-serif';
/** 同一个汉字在中文与日文中写法不同，字体随语言选取 */
export const FONTS: Translated = {
  zh: `${LATIN}, "PingFang SC", "Microsoft YaHei UI", ${FALLBACK}`,
  en: `${LATIN}, ${FALLBACK}`,
  ja: `${LATIN}, "Hiragino Sans", "Yu Gothic UI", "Noto Sans JP", ${FALLBACK}`,
};
