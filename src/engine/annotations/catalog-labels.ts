import type { Kind } from '../../core/astro/catalog.ts';
import { nameIn } from '../../core/astro/language.ts';
import type { FrameState } from '../frame.ts';
import { type Annotation, limitingMagnitude } from './annotation.ts';
import type { CatalogIndex } from './catalog-index.ts';
import { drawSymbol, symbolRadius } from './deep-sky-symbols.ts';
import type { SkyProjector } from './sky-projector.ts';

/** 参考视场下标注的最暗恒星与深空天体 */
export const STAR_LIMIT = 1.8;
export const DEEP_SKY_LIMIT = 4.6;
/** 深空天体与暗 2.5 等的恒星同等重要 */
const DEEP_SKY_PRIORITY = -2.5;
/** 轮廓再大，文字也不离中心更远，像素 */
const MAX_GAP = 90;

export const starLabels =
  (stars: CatalogIndex) =>
  (sky: SkyProjector, frame: FrameState): Annotation[] =>
    stars.visible(sky, frame, limitingMagnitude(STAR_LIMIT, sky)).map(({ object, rank, at }) => ({
      id: `star:${object.names.join()}`,
      text: nameIn(frame.language, object),
      at,
      gap: 8,
      priority: rank,
      style: { size: 12, color: 'rgb(226 234 252 / 78%)' },
      object,
    }));

const TINTS: Partial<Record<Kind, string>> = {
  星系: '178 190 255',
  星系群: '178 190 255',
  疏散星团: '150 212 255',
  球状星团: '255 214 150',
};
const NEBULA_TINT = '255 170 178';

export const deepSkyLabels =
  (objects: CatalogIndex) =>
  (sky: SkyProjector, frame: FrameState): Annotation[] =>
    objects
      .visible(sky, frame, limitingMagnitude(DEEP_SKY_LIMIT, sky))
      .map(({ object, rank, at }) => {
        const radius = symbolRadius(object, sky);
        const tint = TINTS[object.kind] ?? NEBULA_TINT;
        return {
          id: `deep:${object.names.join()}`,
          text: nameIn(frame.language, object),
          at,
          gap: Math.min(MAX_GAP, radius) + 4,
          priority: rank + DEEP_SKY_PRIORITY,
          style: { size: 12, color: `rgb(${tint} / 85%)` },
          mark: (context, point) => drawSymbol(context, point, object.kind, radius, tint),
          object,
        };
      });
