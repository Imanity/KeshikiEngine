/** 画面上的标注可用的语言 */
export const LANGUAGES = ['zh', 'en', 'ja'] as const;
export type Language = (typeof LANGUAGES)[number];

export type Translated = Record<Language, string>;

interface Named {
  /** 中文名在前，没有时为编号 */
  names: string[];
  /** 其他语言的名称；没有日文名的沿用英文，没有英文名的沿用编号 */
  translations?: { en?: string; ja?: string };
}

export const nameIn = (language: Language, { names, translations }: Named) =>
  (language === 'zh' ? undefined : (translations?.[language] ?? translations?.en)) ?? names[0];
