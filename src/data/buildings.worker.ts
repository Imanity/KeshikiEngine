import { classifyRings, type VectorTileFeature, type VectorTileLayer } from '@mapbox/vector-tile';
import {
  facadeOf,
  type LookTags,
  roofColor,
  seedOf,
  wallColor,
} from '../core/buildings/appearance.ts';
import { beaconCandela, beaconsOn, LEAST_BEACON_M } from '../core/buildings/beacons.ts';
import { BuiltUpMap } from '../core/buildings/built-up.ts';
import { addFarTowers, FAR_M, lowestAround } from '../core/buildings/far-towers.ts';
import { lowestGround } from '../core/buildings/footing.ts';
import { fallsShort } from '../core/buildings/footprints.ts';
import { surveyedFoot } from '../core/buildings/grounds.ts';
import {
  cityLikeness,
  guessHeight,
  type HeightTags,
  statedBottom,
  statedHeight,
} from '../core/buildings/height.ts';
import type { HighRise } from '../core/buildings/high-rises.ts';
import { landmarksAround } from '../core/buildings/landmark.ts';
import { areaOf, MassBuilder } from '../core/buildings/massing.ts';
import { mayHaveModels } from '../core/buildings/model-tiles.ts';
import { nameOf, type Tower, townscapeOf } from '../core/buildings/obstacles.ts';
import { footholdAt } from '../core/buildings/outcrops.ts';
import { type Corner, clipToTile, contains, type Ring, wind } from '../core/buildings/outline.ts';
import { boundsOf, bySector } from '../core/buildings/sectors.ts';
import { silhouetteOf } from '../core/buildings/silhouette.ts';
import { RAD } from '../core/math/vec3.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import { layOutBridges, type RoadsAround } from '../core/roads/build-bridges.ts';
import { addPost, POSTS_WITHIN_M } from '../core/roads/lamp-posts.ts';
import { groundLines } from '../core/roads/spans.ts';
import { type Light, lampsAlong, packLights, roadDensity } from '../core/roads/street-lamps.ts';
import { BuildingBulk } from '../core/terrain/bare-ground.ts';
import { lowerTowns } from '../core/terrain/elevation-map.ts';
import { eastNorthOf, groundTrack } from '../core/terrain/geodesy.ts';
import { type LevelHeights, smoothGroundAt } from '../core/terrain/ground-levels.ts';
import { fromMercator, metersPerPixel, toMercator, worldSize } from '../core/terrain/mercator.ts';
import { earthCurve, type Outlook } from '../core/terrain/skyline.ts';
import { loadBridges } from './bridges.ts';
import { buildModels, type Models, type StandingLandmark } from './building-models.ts';
import { BUILDING_ZOOM, loadBuildingTile, parseTile } from './building-tiles.ts';
import type {
  BuildingJob,
  BuildingRequest,
  Buildings,
  Footing,
  ReplyBody,
  Stage,
  Town,
} from './buildings.ts';
import { includesBuildings } from './elevation-tiles.ts';
import { loadHighRises } from './high-rises.ts';
import { type LoadedLandmark, loadLandmarks } from './landmarks.ts';
import { downloadModels, type LoadedModel } from './model-download.ts';
import { retry } from './retry.ts';

const TILES = 2 ** BUILDING_ZOOM;
/** 画出多远以内的建筑，米；更远处一栋普通的楼不到 0.1° 高 */
const RADIUS_M = 5_000;
/** 地图上的高楼：至少这么高，米。离桥塔的中心不超过 SAME_TOWER_M、又差不多高的就是桥塔 */
const TOWER_M = 40;
const SAME_TOWER_M = 25;
const SAME_TOWER_SHARE = 0.8;
const NO_ROADS: RoadsAround = { lines: [], rivers: [], towers: [] };
/** 主缆上每盏灯的光强，cd；四面八方一样亮时约合 750 lm。没有找到公布的数值，是示意 */
const CABLE_CANDELA = 60;
/** 密集的城市里先画近处，瓦片解压后超过这么多就不再往外；实际下载的约为一半 */
const BUDGET_BYTES = 12e6;
/** 瓦片的一角可以更远；超出这么多的不画，米 */
const CORNER_M = RADIUS_M * 1.5;
/** 地图与模型的高度相差不到这个比例，便认为说的是同一栋；此时占地按这么多倍计，优先采用它的名称 */
const SAME_HEIGHT = 0.1;
const MATCHING = 1e6;

type Tags = HeightTags &
  LookTags & {
    id: string;
    '@name'?: string;
    names?: string;
    /** 部件所属的建筑 */
    building_id?: string;
    is_underground?: boolean;
    roof_shape?: string;
    roof_height?: number;
    roof_direction?: number;
    roof_orientation?: string;
  };

/** 分成部件描绘的一栋楼；owner 为它在楼的列表中的序号 */
interface Whole {
  tags: Tags;
  owner: number;
}

interface Tile {
  x: number;
  y: number;
  /** 离机位最近处，以瓦片边长计 */
  distance: number;
}

/** 瓦片的边长，米 */
const tileWidth = (latitude: number) => metersPerPixel(latitude, 0) * (worldSize(0) / TILES);

/** 机位四周的瓦片，由近到远 */
function tilesAround({ latitude, longitude, marginM }: BuildingRequest): Tile[] {
  const [cx, cy] = toMercator(latitude, longitude).map((value) => value * TILES);
  const reach = (RADIUS_M + marginM) / tileWidth(latitude);
  const tiles: Tile[] = [];
  for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(TILES - 1, cy + reach); y++)
    for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
      const distance = Math.hypot(Math.max(0, x - cx, cx - x - 1), Math.max(0, y - cy, cy - y - 1));
      if (distance <= reach) tiles.push({ x, y, distance });
    }
  return tiles.sort((a, b) => a.distance - b.distance);
}

/** 由近到远逐圈下载；reachM 为已载入的范围 */
async function loadTiles(request: BuildingRequest, report: (fraction: number) => void) {
  const waiting = tilesAround(request);
  const loaded: (Tile & { data: ArrayBuffer })[] = [];
  let bytes = 0;
  for (let ring = 1; waiting.length > 0 && bytes < BUDGET_BYTES; ring++) {
    const next = waiting.findIndex(({ distance }) => distance >= ring);
    const batch = waiting.slice(0, next < 0 ? waiting.length : next);
    const total = loaded.length + waiting.length;
    let finished = loaded.length;
    const loadOne = async (tile: Tile) => {
      const x = ((tile.x % TILES) + TILES) % TILES;
      const data = await retry(() => loadBuildingTile(x, tile.y, request.keepIn));
      report(++finished / total);
      return { ...tile, data };
    };
    try {
      const added = await Promise.all(batch.map(loadOne));
      loaded.push(...added);
      bytes += added.reduce((sum, { data }) => sum + data.byteLength, 0);
      waiting.splice(0, batch.length);
    } catch (error) {
      // 离线时，远处可能没有留存；近处的仍可以画
      if (loaded.length === 0 || request.keepIn) throw error;
      console.warn('远处的建筑未能载入', error);
      break;
    }
  }
  const nearest = waiting[0]?.distance ?? Number.POSITIVE_INFINITY;
  return { tiles: loaded, reachM: Math.min(RADIUS_M, nearest * tileWidth(request.latitude)) };
}

const featuresOf = (layer: VectorTileLayer | undefined) =>
  Array.from({ length: layer?.length ?? 0 }, (_, i) => (layer as VectorTileLayer).feature(i));

const tagsOf = (feature: VectorTileFeature) => feature.properties as unknown as Tags;

/** 瓦片中的轮廓在一级地形中的外接矩形：[西, 东, 北, 南]，单位为格 */
function boundsIn(level: LevelHeights, tile: Tile, extent: number, ring: Ring) {
  const scale = worldSize(level.zoom) / TILES / extent;
  const [x, y] = [tile.x * scale * extent - level.left, tile.y * scale * extent - level.top];
  const bounds = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  const [across, down] = [[...bounds], [...bounds]];
  for (const corner of ring) {
    across[0] = Math.min(across[0], corner.x);
    across[1] = Math.max(across[1], corner.x);
    down[0] = Math.min(down[0], corner.y);
    down[1] = Math.max(down[1], corner.y);
  }
  return [...across.map((v) => v * scale + x), ...down.map((v) => v * scale + y)];
}

/** 各块瓦片中的建筑，以及大致的占地面积，m² */
const footprintsOf = (tile: Tile, layer: VectorTileLayer | undefined, latitude: number) =>
  featuresOf(layer).map((feature) => {
    const [outer] = feature.loadGeometry();
    const areaM2 = areaOf([outer]) * (tileWidth(latitude) / feature.extent) ** 2;
    return { tile, feature, outer, areaM2 };
  });

/** 地形中混有楼高时将其去掉 */
function lowerTerrain(
  footprints: ReturnType<typeof footprintsOf>,
  city: number,
  { levels, outlook }: Footing,
  site: Point,
) {
  const [nearest] = levels;
  const bulk = new BuildingBulk(nearest);
  for (const { tile, feature, outer, areaM2 } of footprints) {
    const tags = tagsOf(feature);
    const heightM = statedHeight(tags) ?? guessHeight(tags.class, areaM2, city, 0.5);
    const [west, east, north, south] = boundsIn(nearest, tile, feature.extent, outer);
    bulk.add(west, east, north, south, areaM2 * heightM);
  }
  return lowerTowns(levels, bulk, site, outlook);
}

/** 地图上四周的建筑，以及它们所立的地形 */
function readMap(
  { tiles, reachM }: Awaited<ReturnType<typeof loadTiles>>,
  site: Point,
  footing: Footing,
) {
  const layersOf = tiles.map(({ data }) => (data.byteLength > 0 ? parseTile(data) : {}));
  const footprints = layersOf.flatMap(({ building }, i) =>
    footprintsOf(tiles[i], building, site.latitude),
  );
  const city = cityLikeness(footprints.map(({ areaM2 }) => areaM2));
  const lowered = footing.bare ? null : lowerTerrain(footprints, city, footing, site);
  const levels = footing.levels.map((level, i) => {
    if (!lowered) return level;
    const { groundElevationM, heights, highestM } = lowered.levels[i];
    // 修正过的地形交给主线程后便不能再读，因此留一份
    return { ...level, groundElevationM, heights: heights.slice(), highestM };
  });
  // 走开几步以后，脚下与地形的零点不一样高
  const eyeHeightM = footholdAt(levels, site) + footing.outlook.eyeHeightM;
  const outlook = { ...footing.outlook, eyeHeightM };
  return { tiles, reachM, layersOf, city, lowered, levels, outlook };
}

function survey(
  { tiles, reachM, layersOf, city, levels, outlook }: ReturnType<typeof readMap>,
  highRises: HighRise[],
  { latitude, longitude }: Point,
  models: Models | null,
  roads: RoadsAround,
): Buildings {
  const site = { latitude, longitude, ...outlook };
  const builder = new MassBuilder();
  const builtUp = new BuiltUpMap();
  const toLocal = eastNorthOf(site);
  const curve = earthCurve(outlook);
  const [level] = levels;
  /** 前面的各栋是地标与实测的模型 */
  const towers: Tower[] = models?.towers.map((tower) => ({ ...tower })) ?? [];
  /** 各栋模型的名称来自哪里：地图上在它以内的各栋中，先取高度相符的，再取占地最大的 */
  const named = new Map(models?.landmarks.map((_, owner) => [owner, Number.POSITIVE_INFINITY]));
  const isModelled = (outline: Ring, { name, heightM }: Pick<Tower, 'name' | 'heightM'>) => {
    if (models?.trimmings.has(outline)) return true;
    const largest = models?.footprints.replacing(outline) ?? null;
    if (!models || largest === null || !name) return largest !== null;
    // 塔楼与裙楼分开时，占地最多的往往是裙楼，名称应当归塔楼
    const twin = models.footprints
      .within(outline)
      .find((owner) => Math.abs(heightM / towers[owner].heightM - 1) < SAME_HEIGHT);
    const owner = twin ?? largest;
    const rank = areaOf([outline]) * (twin === undefined ? 1 : MATCHING);
    if (rank > (named.get(owner) ?? 0)) {
      named.set(owner, rank);
      towers[owner].name = name;
    }
    return true;
  };

  /**
   * 一处轮廓以内最高的模型，米。地标的高度逐座核对过，地图上标得再高也由它代替：
   * 灯塔常把灯的海拔当作塔高，雷因格角 12 m 的塔标成了 165 m
   */
  const tallestIn = (outline: Ring) =>
    (models?.footprints.within(outline) ?? []).reduce(
      (tallest, owner) =>
        owner < (models?.landmarks.length ?? 0)
          ? Number.POSITIVE_INFINITY
          : Math.max(tallest, towers[owner].heightM),
      0,
    );
  const toRing = (tile: Tile, extent: number, points: Corner[]) =>
    points.map(({ x, y, cut }) => {
      const [latitude, longitude] = fromMercator(
        (tile.x + x / extent) / TILES,
        (tile.y + y / extent) / TILES,
      );
      const [east, north] = toLocal({ latitude, longitude });
      return { x: east, y: north, cut };
    });
  /**
   * 地图上标注的高度，与原处最高的模型。分成部件的楼合在一起看：
   * 塔楼与裙楼在模型中常是两栋，只看裙楼会误以为差得很远
   */
  const heights = new Map<string, { statedM: number; modelM: number }>();
  const compareHeights = (tile: Tile, feature: VectorTileFeature) => {
    const tags = tagsOf(feature);
    const id = tags.building_id ?? tags.id;
    const known = heights.get(id) ?? { statedM: 0, modelM: 0 };
    known.statedM = Math.max(known.statedM, statedHeight(tags) ?? 0);
    for (const [outer] of classifyRings(feature.loadGeometry()))
      known.modelM = Math.max(known.modelM, tallestIn(toRing(tile, feature.extent, outer)));
    heights.set(id, known);
  };
  const lacksModel = (id: string) => {
    const { statedM, modelM } = heights.get(id) ?? { statedM: 0, modelM: 0 };
    return fallsShort(modelM, statedM);
  };

  const bridges = layOutBridges(
    roads,
    site,
    levels,
    (models?.landmarks ?? []).flatMap(({ landmark: { latitude, longitude, deck }, heightM }) =>
      deck ? [{ latitude, longitude, deck, heightM }] : [],
    ),
  );
  /** 按地图画出的高塔，可能是桥塔 */
  const tall: { x: number; y: number; topM: number }[] = [];
  /** 地图上有的桥塔只有一个轮廓，照着画会成为堵住桥面的一堵墙 */
  const isWalledPylon = (outer: Ring) =>
    bridges.pylons.some(({ x, y, halfWidthM }) => halfWidthM > 0 && contains(outer, x, y));
  /** 按地图画出的各栋 */
  const drawn = new Set<number>();
  /** 分成部件的楼；跨在几块瓦片上时只算一栋 */
  const wholes = new Map<string, Whole>();
  const wholeOf = (tags: Tags) => {
    const whole = wholes.get(tags.id) ?? {
      tags,
      owner: towers.push({ name: null, heightM: 0, guessed: false }) - 1,
    };
    wholes.set(tags.id, whole);
    // 部件所在的瓦片先到时，还没有整栋的名称
    Object.assign(whole.tags, tags);
    const tower = towers[whole.owner];
    tower.name ??= nameOf(tags);
    tower.heightM = Math.max(tower.heightM, statedHeight(tags) ?? 0);
    return whole;
  };

  /** whole 为部件所属的整栋建筑，部件没有注明的外观由此继承 */
  const addFeature = (tile: Tile, feature: VectorTileFeature, whole: Whole | null) => {
    const tags = tagsOf(feature);
    const looks = { ...whole?.tags, ...tags };
    const { extent } = feature;
    const seed = seedOf(tags.id ?? '');
    for (const polygon of classifyRings(feature.loadGeometry())) {
      const pieces = polygon.map((ring) =>
        // 首尾两点相同，去掉一个
        clipToTile(
          ring.slice(0, -1).map(({ x, y }) => ({ x, y })),
          extent,
        ),
      );
      if (pieces[0].length < 3) continue;
      const ground = lowestGround(level, boundsIn(level, tile, extent, pieces[0]));
      const rings = pieces
        .filter((ring) => ring.length > 2)
        .map((ring, i) => wind(toRing(tile, extent, ring), i === 0));
      const [outer] = rings;
      const [{ x, y }] = outer;
      // 人站在楼里时四面是墙，不如当它不存在
      if (Math.hypot(x, y) > CORNER_M || contains(outer, 0, 0)) continue;
      const areaM2 = areaOf(rings);
      const stated = statedHeight(tags);
      const known = whole ? towers[whole.owner] : { name: nameOf(tags), heightM: stated ?? 0 };
      if (statedBottom(tags) === 0) builtUp.add(x, y, areaM2);
      if (!lacksModel(tags.building_id ?? tags.id) && isModelled(outer, known)) continue;
      const topM = stated ?? guessHeight(tags.class, areaM2, city, seed);
      const bottomM = Math.min(statedBottom(tags), topM);
      if (bottomM === 0 && isWalledPylon(outer)) continue;
      const owner = whole?.owner ?? towers.length;
      if (whole) towers[owner].heightM = Math.max(towers[owner].heightM, topM);
      else towers.push({ name: known.name, heightM: topM, guessed: stated === null });
      drawn.add(owner);
      if (topM >= TOWER_M) tall.push({ x, y, topM });
      const facade = facadeOf(looks, areaM2, bottomM, topM);
      builder.add({
        rings,
        ground: ground - (x * x + y * y) * curve,
        bottomM,
        topM,
        roof: {
          shape: tags.roof_shape ?? 'flat',
          heightM: tags.roof_height,
          direction: tags.roof_direction === undefined ? undefined : tags.roof_direction * RAD,
          orientation: tags.roof_orientation,
        },
        facade,
        wallColor: wallColor(looks, facade, seed),
        roofColor: roofColor(looks),
        seed,
        owner,
      });
    }
  };

  if (models)
    for (const [i, { building, building_part }] of layersOf.entries())
      for (const feature of [...featuresOf(building), ...featuresOf(building_part)])
        compareHeights(tiles[i], feature);
  for (const [i, tile] of tiles.entries()) {
    const layers = layersOf[i];
    const parts = featuresOf(layers.building_part).filter((feature) => {
      const tags = tagsOf(feature);
      return !tags.is_underground && statedHeight(tags) !== null;
    });
    // 分成部件描绘的楼，只画部件；整体的轮廓会把它们包住
    const divided = new Set(parts.map((part) => tagsOf(part).building_id));
    for (const building of featuresOf(layers.building)) {
      const tags = tagsOf(building);
      if (tags.is_underground) continue;
      if (divided.has(tags.id)) wholeOf(tags);
      else addFeature(tile, building, null);
    }
    for (const part of parts) {
      const id = tagsOf(part).building_id ?? '';
      addFeature(tile, part, wholeOf({ id }));
    }
  }
  const leastBeaconM = LEAST_BEACON_M[mayHaveModels(site) ? 'japan' : 'elsewhere'];
  const [cables, beacons]: Light[][] = [[], []];
  const decks = bridges.draw(
    (...face) => builder.addFace(...face),
    ({ x, y }, topM) =>
      tall.some(
        (tower) =>
          tower.topM > SAME_TOWER_SHARE * topM &&
          Math.hypot(tower.x - x, tower.y - y) < SAME_TOWER_M,
      ),
    {
      onCable: ([x, y, z]) => cables.push({ x, y, z, candela: CABLE_CANDELA, tone: 1 }),
      onTower: ([x, y, z], heightM) => {
        if (heightM < leastBeaconM) return;
        beacons.push({ x, y, z, candela: beaconCandela(heightM, 0), tone: 0 });
      },
    },
  );
  addPosts(builder, roads, site, levels);
  const modelled = models ? models.towers.length - models.landmarks.length : 0;
  const near = {
    lowestM: Math.min(builder.extent.lowestM, models?.lowestM ?? 0),
    highestM: Math.max(builder.extent.highestM, models?.highestM ?? 0),
    count: drawn.size + (models?.towers.length ?? 0),
    modelled,
    guessed: [...drawn].filter((owner) => towers[owner].guessed).length,
  };

  const loaded = new Set(tiles.map(({ x, y }) => `${x}/${y}`));
  const isDrawn = (outline: Point[], distanceM: number, tower: Tower) => {
    const [{ latitude, longitude }] = outline;
    const [x, y] = toMercator(latitude, longitude).map((value) => Math.floor(value * TILES));
    if (distanceM <= CORNER_M && loaded.has(`${x}/${y}`)) return true;
    const ring = outline.map(toLocal).map(([east, north]) => ({ x: east, y: north }));
    return !fallsShort(tallestIn(ring), tower.heightM) && isModelled(ring, tower);
  };
  const far = addFarTowers(builder, highRises, site, levels, isDrawn, towers.length);

  const all = [...towers, ...far];
  const { wallOwners, ...massing } = bySector(builder.finish());
  const solid = { ...massing, wallOwners };
  const outlined = models && { ...models, shapes: [...models.shapes, ...models.crowns] };
  beacons.push(...beaconsOn(solid, models?.shapes ?? [], all, leastBeaconM));
  return {
    ...massing,
    models: (models?.shapes ?? []).map(({ owners: _, ...shape }, i) => ({
      ...shape,
      bounds: boundsOf(shape.positions),
      photo: models?.photos[i] ?? null,
    })),
    trees: models?.trees ?? [],
    ...near,
    landmarks: (models?.landmarks ?? []).map(({ landmark, heightM }) => ({
      id: landmark.id,
      elevationM: level.groundElevationM + heightM,
    })),
    ...townscapeOf(silhouetteOf(outlook.eyeHeightM, solid, outlined), all),
    builtUp: builtUp.finish(),
    site: { latitude, longitude, elevationM: level.groundElevationM },
    reachM,
    farCount: far.length,
    lights: {
      decks: packLights(decks),
      cables: packLights(cables),
      beacons: packLights(beacons),
    },
  };
}

/** 近处地面上的灯杆。灯的位置由道路 worker 另行推算，两边的结果相同 */
function addPosts(
  builder: MassBuilder,
  { lines }: RoadsAround,
  site: Point & Pick<Outlook, 'refraction'>,
  levels: LevelHeights[],
) {
  const { latitude } = site;
  const curve = earthCurve(site);
  const near = lampsAlong(groundLines(lines, latitude), site, roadDensity(lines, latitude));
  for (const lamp of near) {
    const distanceM = Math.hypot(lamp.x, lamp.y);
    if (distanceM > POSTS_WITHIN_M) continue;
    const at = groundTrack(site, Math.atan2(lamp.x, lamp.y))(distanceM);
    const ground = smoothGroundAt(levels, ...at) - distanceM ** 2 * curve;
    addPost((...face) => builder.addFace(...face), { ...lamp, z: ground + lamp.heightM });
  }
}

/** 其中的大块数据，交给主线程时不必复制 */
const largeParts = ({ buildings, lowered }: Town) => [
  ...[
    buildings.walls,
    buildings.wallTints,
    buildings.roofs,
    buildings.roofNormals,
    buildings.roofTints,
    buildings.wallReaches,
    buildings.roofHeights,
    ...Object.values(buildings.silhouette),
    buildings.builtUp,
    ...Object.values(buildings.lights),
    ...buildings.models.flatMap(({ photo: _, bounds: __, ...shape }) => Object.values(shape)),
    ...buildings.trees.flatMap(({ vertices, indices }) => [vertices, indices]),
    ...(lowered?.levels ?? []).flatMap(({ heights, normals, sky }) => [
      heights,
      ...(normals && sky ? [normals, sky] : []),
    ]),
  ].map(({ buffer }) => buffer as ArrayBuffer),
  ...buildings.models.flatMap(({ photo }) => photo?.image ?? []),
];

/** 高程中是否混有楼高；旧的离线机位没有留存这一项，无从得知时不修正 */
const isBumpy = ({ latitude, longitude }: Point, keepIn?: string) =>
  includesBuildings(latitude, longitude, keepIn).catch(() => false);

/** 各座地标的地面：先用实测的海拔；高程中混有楼高时，取四周的最低处 */
const stand = (landmarks: LoadedLandmark[], levels: LevelHeights[]) =>
  Promise.all(
    landmarks.map(async ({ landmark, shape }): Promise<StandingLandmark> => {
      const footM = surveyedFoot(landmark);
      if (footM !== null) return { landmark, shape, heightM: footM - levels[0].groundElevationM };
      const heightM = (await isBumpy(landmark))
        ? lowestAround(levels, landmark)
        : smoothGroundAt(levels, landmark.latitude, landmark.longitude);
      return { landmark, shape, heightM };
    }),
  );

type Send = (reply: ReplyBody, transfer?: Transferable[]) => void;

/**
 * 先画地标的精细模型，它们随库发布，载得快，地图上的建筑载不到时也仍然看得见；
 * 再按地图画出四周的建筑，最后换上实测的模型。后者数据量大，不能让画面一直等着。
 */
async function work({ request, root }: BuildingJob, cancelled: AbortSignal, send: Send) {
  const { footing, keepIn, detailed } = request;
  const report = (stage: Stage) => (progress: number) => send({ stage, progress });
  const highRises = loadHighRises(request, FAR_M, root).catch((error): HighRise[] => {
    console.warn('远处的高楼未能载入', error);
    return [];
  });
  // 桥只是点缀，载不到时建筑照常画出
  const loadingRoads = loadBridges(request, root);
  const roads = loadingRoads.catch((error) => {
    console.warn('桥梁未能载入', error);
    return NO_ROADS;
  });
  /** 画出地图与模型中的各栋 */
  const show = async (
    map: ReturnType<typeof readMap>,
    far: HighRise[],
    landmarks: StandingLandmark[],
    loaded: LoadedModel[],
    rest: Omit<Town, 'buildings'>,
  ) => {
    const models =
      loaded.length + landmarks.length > 0
        ? await buildModels(loaded, landmarks, { ...request, ...map.outlook }, map.levels)
        : null;
    cancelled.throwIfAborted();
    const bridges = rest.partial ? NO_ROADS : await roads;
    cancelled.throwIfAborted();
    const town = { buildings: survey(map, far, request, models, bridges), ...rest };
    send({ town }, largeParts(town));
  };
  const loading = loadTiles(request, report('buildings'));
  loading.catch(() => {}); // 画完地标才等它的结果，在那之前失败也不算遗漏
  const nearby = footing ? await loadLandmarks(request, root) : [];
  if (footing && nearby.length > 0) {
    const empty = readMap({ tiles: [], reachM: 0 }, request, { ...footing, bare: true });
    const landmarks = await stand(nearby, empty.levels);
    await show(empty, [], landmarks, [], { lowered: null, partial: true });
  }
  const tiles = await loading;
  const bumpy = await isBumpy(request, keepIn);
  if (keepIn)
    await Promise.all([
      loadingRoads,
      ...landmarksAround(request).map(({ landmark }) => isBumpy(landmark, keepIn)),
    ]);
  const far = await highRises;
  const map = footing && readMap(tiles, request, { ...footing, bare: footing.bare || !bumpy });
  const landmarks = map ? await stand(nearby, map.levels) : [];
  if (map) await show(map, far, landmarks, [], { lowered: map.lowered, partial: false });
  if (!detailed) return;
  const reportModels = report('models');
  // 查询目录也要一两秒，先让界面知道已经开始
  reportModels(0);
  try {
    const loaded = await downloadModels(request, cancelled, reportModels);
    if (map && loaded.length > 0)
      await show(map, far, landmarks, loaded, { lowered: null, partial: false });
  } catch (error) {
    cancelled.throwIfAborted();
    // 正在保存机位时须让人知道没有存全；平时已有按地图画出的，仍可以用
    if (keepIn) throw error;
    console.warn('城市模型未能载入', error);
  }
}

const jobs = new Map<number, AbortController>();

self.onmessage = async ({ data }: MessageEvent<BuildingJob | { cancelled: number }>) => {
  if ('cancelled' in data) return jobs.get(data.cancelled)?.abort();
  const { id } = data;
  const controller = new AbortController();
  jobs.set(id, controller);
  const send: Send = (reply, transfer = []) => self.postMessage({ id, ...reply }, { transfer });
  try {
    await work(data, controller.signal, send);
    send({ done: true });
  } catch (error) {
    if (!controller.signal.aborted) send({ error: String(error) });
  } finally {
    jobs.delete(id);
  }
};
