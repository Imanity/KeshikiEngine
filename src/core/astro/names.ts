import type { BodyId } from './ephemeris.ts';
import type { Translated } from './language.ts';

export const BODY_NAMES: Record<BodyId, Translated> = {
  Sun: { zh: '太阳', en: 'Sun', ja: '太陽' },
  Moon: { zh: '月亮', en: 'Moon', ja: '月' },
  Mercury: { zh: '水星', en: 'Mercury', ja: '水星' },
  Venus: { zh: '金星', en: 'Venus', ja: '金星' },
  Mars: { zh: '火星', en: 'Mars', ja: '火星' },
  Jupiter: { zh: '木星', en: 'Jupiter', ja: '木星' },
  Saturn: { zh: '土星', en: 'Saturn', ja: '土星' },
  Uranus: { zh: '天王星', en: 'Uranus', ja: '天王星' },
  Neptune: { zh: '海王星', en: 'Neptune', ja: '海王星' },
};
