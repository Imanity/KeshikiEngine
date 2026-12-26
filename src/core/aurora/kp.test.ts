import { describe, expect, it } from 'vitest';
import { kpAt, kpLabel, parseKpForecast, parseKpOutlook } from './kp.ts';

const FORECAST = [
  { time_tag: '2026-11-10T21:00:00', kp: 2.33, observed: 'observed', noaa_scale: null },
  { time_tag: '2026-11-11T00:00:00', kp: 2.67, observed: 'estimated', noaa_scale: null },
  { time_tag: '2026-11-11T03:00:00', kp: 5.33, observed: 'predicted', noaa_scale: 'G1' },
];
const OUTLOOK = `:Product: 27-day Space Weather Outlook Table 27DO.txt
#   UTC      Radio Flux   Planetary   Largest
#  Date       10.7 cm      A Index    Kp Index
2026 Nov 11     120          10          3
2026 Nov 12     120          10          3
2026 Nov 17      95          20          5
`;

describe('NOAA 的 Kp 预报', () => {
  const forecast = parseKpForecast(FORECAST);
  const outlook = parseKpOutlook(OUTLOOK);

  it('逐三小时的一段，区分实测、估计与预报', () => {
    expect(forecast.map(({ kind }) => kind)).toEqual(['observed', 'estimated', 'predicted']);
    const startMs = Date.UTC(2026, 10, 11, 3);
    expect(forecast[2]).toEqual({
      startMs,
      endMs: startMs + 3 * 3.6e6,
      kp: 5.33,
      kind: 'predicted',
    });
  });

  it('27 天展望每天一段', () => {
    expect(outlook).toHaveLength(3);
    const [startMs, endMs] = [Date.UTC(2026, 10, 17), Date.UTC(2026, 10, 18)];
    expect(outlook[2]).toEqual({ startMs, endMs, kp: 5, kind: 'outlook' });
  });

  it('先用三小时的值，再用展望，都没有时为空', () => {
    const at = (day: number, hour: number) =>
      kpAt([...forecast, ...outlook], Date.UTC(2026, 10, day, hour));
    expect(at(11, 4)?.kp).toBe(5.33);
    expect(at(12, 4)?.kind).toBe('outlook');
    expect(at(30, 4)).toBeNull();
  });

  it('格式不符时报错，而不是当作平静', () => {
    expect(() => parseKpForecast([{ ...FORECAST[0], time_tag: 'x' }])).toThrow('Kp');
    expect(() => parseKpForecast([{ ...FORECAST[0], kp: '3' }])).toThrow('Kp');
    expect(() => parseKpForecast({})).toThrow('Kp');
    expect(() => parseKpOutlook('nothing')).toThrow('展望');
  });

  it('以三分之一为一级标注', () => {
    expect([4.67, 5, 5.33, 0].map(kpLabel)).toEqual(['5−', '5', '5+', '0']);
  });
});
