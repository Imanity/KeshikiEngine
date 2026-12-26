import { expect, it } from 'vitest';
import {
  exceedance,
  foamLevel,
  lastingShare,
  THICK,
  THIN_ALBEDO,
  whitecapCover,
} from './whitecaps.ts';

it('白沫的覆盖率：10 m/s 约 1%，15 m/s 约 4%，微风时没有', () => {
  expect(whitecapCover(10)).toBeCloseTo(0.0099, 4);
  expect(whitecapCover(15)).toBeCloseTo(0.0394, 3);
  expect(whitecapCover(3)).toBe(0);
});

it('正态分布的尾部与数表相符', () => {
  expect(exceedance(0)).toBeCloseTo(0.5, 4);
  expect(exceedance(1)).toBeCloseTo(0.15866, 4);
  expect(exceedance(-1)).toBeCloseTo(0.84134, 4);
  expect(exceedance(2.3263)).toBeCloseTo(0.01, 4);
  expect(exceedance(3.0902) / 0.001).toBeCloseTo(1, 1);
});

it('图案高于界限处恰好覆盖给定的比例', () => {
  for (const share of [1e-4, 0.01, 0.3]) expect(exceedance(foamLevel(share))).toBeCloseTo(share, 6);
});

it('浓淡两部分的平均反照率为 0.22', () => {
  expect(THICK.share * THICK.albedo + (1 - THICK.share) * THIN_ALBEDO).toBeCloseTo(0.22, 6);
  expect(THIN_ALBEDO).toBeGreaterThan(0.05);
});

it('快门越长，白沫的图案越平', () => {
  expect(lastingShare(0)).toBe(1);
  expect(lastingShare(1 / 100)).toBeGreaterThan(0.99);
  expect(lastingShare(3)).toBeCloseTo(2 / Math.E, 6);
  expect(lastingShare(30)).toBeCloseTo(0.18, 2);
});
