import { describe, expect, it } from 'vitest';
import { angleBetween, fromLonLat, normalize, RAD } from '../math/vec3.ts';
import { cometSize, cometState, parseComets } from './comet.ts';

/** MPC CometEls.txt，2026-12-22 下载；含双曲线、近抛物线与椭圆轨道 */
const ELEMENTS = `
    CK24T050  2027 05  6.3457  3.839277  1.002332  352.4921  100.6774   52.3874  20261222   7.4  4.0  C/2024 T5 (ATLAS)                                        MPC xxxxx
    CK25V020  2027 03 23.1161  1.949971  0.999777  102.8060  138.0875   37.3066  20261222   9.0  4.0  C/2025 V2 (Rankin)                                       MPEC 2026-YA2
0002P         2027 02 10.2272  0.338583  0.847331  187.2887  334.0197   11.3479  20261222  14.7  4.0  2P/Encke                                                 MPEC 2026-YA1
0161P         2026 11 27.1773  1.265111  0.836149   47.0643    1.4740   95.7922  20261222   8.5  6.0  161P/Hartley-IRAS                                        MPEC 2026-YA2
0073P     bt  2027 12 25.2756  0.917240  0.700524  214.5638   52.2462    6.1748  20261222  11.5  6.0  73P-BT/Schwassmann-Wachmann                              MPC 000000
`;
const comets = new Map(parseComets(ELEMENTS).map((comet) => [comet.names[0], comet]));

/** MPC 星历服务，地心，J2000：赤经（时分秒）、赤纬（度分秒）、地心距、日心距、星等 */
const EPHEMERIS: [name: string, date: string, ra: number[], dec: number[], ...number[]][] = [
  ['C/2024 T5 (ATLAS)', '2026-12-22', [5, 13, 8.6], [-9, 7, 41], 3.168, 4.018, 15.9],
  ['C/2024 T5 (ATLAS)', '2027-06-20', [6, 36, 48.4], [23, 38, 5], 4.854, 3.859, 16.7],
  ['C/2025 V2 (Rankin)', '2026-12-22', [14, 53, 0.2], [11, 39, 46], 2.614, 2.243, 14.6],
  ['C/2025 V2 (Rankin)', '2027-06-20', [19, 59, 45.6], [13, 48, 20], 1.424, 2.23, 13.3],
  ['2P/Encke', '2026-12-22', [22, 33, 18.3], [4, 31, 26], 0.923, 1.127, 15.0],
  ['2P/Encke', '2027-06-20', [22, 34, 55.6], [-16, 34, 13], 1.503, 2.127, 18.9],
  ['161P/Hartley-IRAS', '2026-12-22', [19, 7, 21.5], [23, 47, 9], 1.705, 1.312, 11.4],
  ['161P/Hartley-IRAS', '2027-06-20', [11, 43, 41.1], [34, 29, 14], 2.895, 2.816, 17.6],
];

const sexagesimal = ([whole, minutes, seconds]: number[]) =>
  (whole < 0 ? -1 : 1) * (Math.abs(whole) + minutes / 60 + seconds / 3600);

describe('彗星', () => {
  // 不计摄动：历元当日应精确，半年后仍远小于彗发
  it.each(EPHEMERIS)('%s 在 %s 与 MPC 星历一致', (name, date, ra, dec, delta, r, magnitude) => {
    const comet = comets.get(name);
    if (!comet) throw new Error(`缺少 ${name}`);
    const state = cometState(comet.elements, Date.parse(`${date}T00:00Z`), null);
    const expected = fromLonLat(sexagesimal(ra) * 15 * RAD, sexagesimal(dec) * RAD);
    const arcsec = (angleBetween(normalize(state.position), expected) / RAD) * 3600;
    expect(arcsec).toBeLessThan(date === '2026-12-22' ? 2 : 20);
    expect(Math.hypot(...state.position)).toBeCloseTo(delta, 2);
    expect(Math.hypot(...state.heliocentric)).toBeCloseTo(r, 2);
    expect(state.magnitude).toBeCloseTo(magnitude, 0);
  });

  it('不收录碎块', () => {
    expect([...comets.keys()]).toHaveLength(4);
  });

  it('海尔–波普彗星（H −2，r 1 AU）的彗尾约一亿公里，彗发约两百万公里', () => {
    const [hale] = parseComets(
      '    CJ95O010  1997 03 29.0385  0.928425  0.994889  130.7518  281.8340   89.7214  20261222  -2.0  4.0  C/1995 O1 (Hale-Bopp)                                    MPC194091',
    );
    const { comaAu, tailAu } = cometSize(hale.elements, 1);
    expect(tailAu).toBeCloseTo(1.9, 0);
    expect(comaAu).toBeCloseTo(0.0145, 3);
  });
});
