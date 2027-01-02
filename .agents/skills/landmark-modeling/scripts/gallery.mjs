/**
 * 更新已完成地标的列表 docs/landmark-gallery.md。
 *
 * node gallery.mjs <id> …
 *     拍下这几座的代表照片所在的机位，与照片并排存入 docs/landmark-gallery/，再重写列表。
 *     先在 landmarks/gallery.json 登记：place 为所在地，“国家 · 地方”；photo 为代表照片，
 *     取自 landmarks/photos/<id>.json。列表按登记的次序排列，eyeHeightM 由这里填写。
 * node gallery.mjs --all
 *     全部重拍，画面有大改时用
 * node gallery.mjs
 *     只重写列表
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { photoShots, ROOT, readJson, shoot } from './shoot.mjs';

const REGISTRY = 'landmarks/gallery.json';
const LIST = 'docs/landmark-gallery.md';
const SITE = 'https://imanity.github.io/Tamatamatori/';
/** 并排图的大小：在 GitHub 的正文里看得清，五十来座合计也只有几 MB */
const PAIRING = { type: 'image/webp', quality: 0.8, maxWidth: 1200, maxHeight: 520 };
/** Tamatamatori 的画幅，全画幅横放时的毫米数 */
const FRAMES = { '3:2': [36, 24], '16:9': [36, 20.25], '1:1': [24, 24] };
/** Tamatamatori 机位格式允许的范围 */
const HIGHEST_EYE_M = 200;
const FOCAL_LENGTHS_MM = [8, 1000];
/** 与演示页默认画出的内容相同 */
const LAYERS = ['buildings', 'forest', 'sun', 'moon', 'stars', 'milkyWay'];

const gallery = readJson(REGISTRY);
const names = new Map(
  readJson('src/core/buildings/landmarks.json').map(({ id, name }) => [id, name]),
);

function coverOf(id) {
  const { photo } = gallery[id];
  const [shot] = photoShots(id, [photo]);
  const credit = readJson(`landmarks/photos/${id}.json`).photos[photo];
  if (!credit.time)
    fail(`${id} 的照片 ${photo} 没有登记拍摄时刻 time；查不到时按光线推定，另记 timeNote`);
  return { shot, credit };
}

/** 比例最接近照片的画幅，焦距取得能把整张照片装进去 */
function framing({ width, height, f }) {
  const portrait = height > width;
  const [long, short] = portrait ? [height, width] : [width, height];
  const [aspectRatio, [longMm, shortMm]] = Object.entries(FRAMES).sort(
    ([, a], [, b]) =>
      Math.abs(Math.log((a[0] / a[1] / long) * short)) -
      Math.abs(Math.log((b[0] / b[1] / long) * short)),
  )[0];
  const focalPx = (f / 36) * width;
  const focalLength = focalPx * Math.min(longMm / long, shortMm / short);
  const [least, most] = FOCAL_LENGTHS_MM;
  return {
    focalLength: round(Math.min(most, Math.max(least, focalLength)), 1),
    sensor: 'full-frame',
    aspectRatio,
    orientation: portrait ? 'portrait' : 'landscape',
  };
}

const round = (value, digits) => Number(value.toFixed(digits));

/** 同一机位、同一时刻的分享链接，格式见 Tamatamatori 的 public/shot-format.md。照片的侧倾无法表示 */
function shareLink(id, shot) {
  const eyeHeightM = gallery[id].eyeHeightM ?? fail(`${id} 还没有拍过，先运行 gallery.mjs ${id}`);
  const code = JSON.stringify({
    format: 'tamatamatori.shot',
    version: 1,
    name: names.get(id),
    position: {
      latitude: round(shot.lat, 7),
      longitude: round(shot.lon, 7),
      heightAboveGround: eyeHeightM,
    },
    view: { azimuth: round(shot.az, 2), pitch: round(shot.alt, 2) },
    camera: framing(shot),
    time: { instant: shot.t, followLocalZone: true },
    layers: Object.fromEntries(LAYERS.map((layer) => [layer, true])),
  });
  return `${SITE}#shot=tmt1:${Buffer.from(code).toString('base64url')}`;
}

/** 许可证的名称连到它的正文 */
function licence(name) {
  if (name === 'CC0') return '[CC0](https://creativecommons.org/publicdomain/zero/1.0/)';
  // 维基共享资源的一种声明：著作权人允许任何人为任何目的使用
  if (name === 'Copyrighted free use') return '作者允许自由使用';
  const [, kind, version, country] = name.match(/^CC (\S+) ([\d.]+)(?: (\w+))?$/) ?? [];
  if (!kind) return name === 'Public domain' ? '公有领域' : fail(`不认识的许可证：${name}`);
  const path = [kind.toLowerCase(), version, country].filter(Boolean).join('/');
  return `[${name}](https://creativecommons.org/licenses/${path}/)`;
}

function fail(message) {
  throw new Error(message);
}

const plain = (text) => text.replace(/[[\]_*]/g, '\\$&');

const notes = ({ timeNote, positionNote }) =>
  `${timeNote ? '；拍摄时刻为推定' : ''}${positionNote ? `；机位：${positionNote}` : ''}`;

function section(id) {
  const { shot, credit } = coverOf(id);
  const name = names.get(id) ?? fail(`目录里没有 ${id}`);
  return `### <a id="${id}"></a>${name}

![${name}：左为照片，右为渲染](landmark-gallery/${id}.webp)

**[在 Tamatamatori 中打开](${shareLink(id, shot)})** · ${gallery[id].place.split(' · ')[1]} · 照片：[${plain(credit.title.replace(/\.\w+$/, ''))}](<${credit.page}>)，${plain(credit.author)}，${licence(credit.license)}${notes(credit)}
`;
}

function writeList() {
  const countries = Map.groupBy(Object.keys(gallery), (id) => gallery[id].place.split(' · ')[0]);
  const overview = [...countries].map(
    ([country, ids]) =>
      `| ${country} | ${ids.length} | ${ids.map((id) => `[${names.get(id)}](#${id})`).join('、')} |`,
  );
  const text = `<!-- 由 .agents/skills/landmark-modeling/scripts/gallery.mjs 生成，勿手改 -->

# 已完成的地标精模

共 ${Object.keys(gallery).length} 座。每座附一张对比图：**左为实拍照片，右为同一机位、同一时刻的渲染**。渲染按晴天画，没有还原当天的云、雾、积雪与潮位；四周的建筑、树木与地面来自地图和卫星影像，不属于精模。

链接在 [Tamatamatori](${SITE}) 中打开同一机位。那里的画幅只有几种，四周会比照片多出一些；照片若有侧倾，链接里是端平的。刚完成、还没有随新版本发布的地标，链接里暂时没有精模。

模型怎样制作、怎样登记见[地标精模](landmarks.md)。对比图的两半各按各自的许可：照片只缩小了尺寸，作者与许可证注明在每座下方；渲染画面含 EOxCloudless 影像（[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)）等数据，出处见[数据源](data-sources.md)。

| 国家 | 座数 | 地标 |
| --- | --- | --- |
${overview.join('\n')}

${[...countries].map(([country, ids]) => `## ${country}\n\n${ids.map(section).join('\n')}`).join('\n')}`;
  writeFileSync(join(ROOT, LIST), text);
  const format = ['node_modules/@biomejs/biome/bin/biome', 'format', '--write', REGISTRY, LIST];
  execFileSync(process.execPath, format, { cwd: ROOT, stdio: 'pipe' });
}

const given = process.argv.slice(2);
const ids = given[0] === '--all' ? Object.keys(gallery) : given;
const unlisted = ids.filter((id) => !gallery[id]);
if (unlisted.length > 0) fail(`先在 ${REGISTRY} 登记：${unlisted.join('、')}`);

/** 卫星影像的服务器有时一块要等十几秒，而列表只收载入完毕的画面，因此多等一会儿 */
const PATIENCE_MS = 180_000;
/** 没有收下的画面；拍完其余的再一并报错 */
const rejected = [];
if (ids.length > 0) {
  mkdirSync(join(ROOT, 'docs/landmark-gallery'), { recursive: true });
  const shots = ids.map((id) => ({ ...coverOf(id).shot, id }));
  await shoot(
    shots,
    PAIRING,
    ({ shot, pair, eyeHeightM, settled }) => {
      if (!settled) {
        rejected.push(`${shot.id} 没有载入完毕，画面不可靠，请重拍`);
        return;
      }
      if (eyeHeightM > HIGHEST_EYE_M) {
        rejected.push(
          `${shot.id} 的机位离地 ${eyeHeightM.toFixed(0)} m，分享链接最多 200 m，请换照片`,
        );
        return;
      }
      writeFileSync(join(ROOT, `docs/landmark-gallery/${shot.id}.webp`), pair);
      gallery[shot.id].eyeHeightM = round(eyeHeightM, 1);
      writeFileSync(join(ROOT, REGISTRY), `${JSON.stringify(gallery, null, 2)}\n`);
    },
    PATIENCE_MS,
  );
}
writeList();
if (rejected.length > 0) fail(rejected.join('\n'));
