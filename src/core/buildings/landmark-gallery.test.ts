import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import gallery from '../../../landmarks/gallery.json' with { type: 'json' };
import { LANDMARKS } from './landmark.ts';

const DEG = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;

const list = readFileSync('docs/landmark-gallery.md', 'utf8');
const sections = new Map(
  list
    .split('### <a id="')
    .slice(1)
    .map((section) => [section.slice(0, section.indexOf('"')), section]),
);

/** 分享链接里的机位 */
function sharedShot(section: string) {
  const code = section.match(/#shot=tmt1:([\w-]+)\)/)?.[1] ?? '';
  return JSON.parse(Buffer.from(code, 'base64url').toString('utf8'));
}

describe('已完成地标的列表', () => {
  it('与目录一致：不漏掉任何一座，也没有多余的', () => {
    const ids = LANDMARKS.map(({ id }) => id).sort();
    expect(Object.keys(gallery).sort()).toEqual(ids);
    expect([...sections.keys()].sort()).toEqual(ids);
  });

  it.each(LANDMARKS.map((landmark) => [landmark.name, landmark] as const))(
    '%s 有对比图、照片的许可，以及在它附近的分享机位',
    (name, { id, latitude, longitude }) => {
      const section = sections.get(id) ?? '';
      expect(existsSync(`docs/landmark-gallery/${id}.webp`)).toBe(true);
      expect(section).toContain(`landmark-gallery/${id}.webp`);
      expect(section).toMatch(/照片：.+(creativecommons\.org|公有领域|作者允许自由使用)/);

      const { name: title, position } = sharedShot(section);
      expect(title).toBe(name);
      const north = latitude - position.latitude * DEG;
      const east = (longitude - position.longitude * DEG) * Math.cos(latitude);
      expect(Math.hypot(north, east) * EARTH_RADIUS_KM).toBeLessThan(10);
    },
  );
});
