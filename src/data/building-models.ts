import {
  facadeOf,
  isTower,
  type LookTags,
  roofColor,
  seedOf,
  usageClass,
  wallColor,
} from '../core/buildings/appearance.ts';
import { groundUnder, settlingOf } from '../core/buildings/footing.ts';
import { Footprints } from '../core/buildings/footprints.ts';
import {
  dressLandmark,
  footprintOf,
  placeLandmark,
  removeLandmarks,
  surroundsEye,
  Trimmings,
} from '../core/buildings/landmark.ts';
import { isLoneTree, type LoneTree, loneTreeOf } from '../core/buildings/lone-tree.ts';
import { bayWidth, type Facade, floorHeight, paint } from '../core/buildings/massing.ts';
import {
  ModelBuilder,
  type ModelMesh,
  type ModelShape,
  moveToSite,
  type Placement,
  type Solid,
} from '../core/buildings/model-mesh.ts';
import { cropPhoto, type PhotoNeed, photoNeed } from '../core/buildings/model-texture.ts';
import type { Tower } from '../core/buildings/obstacles.ts';
import {
  addColors,
  type FaceColors,
  meanAlbedo,
  noColors,
  photoGains,
} from '../core/buildings/photo-light.ts';
import type { Bounds } from '../core/buildings/sectors.ts';
import type { Point } from '../core/photometry/pollution-atlas.ts';
import type { LevelHeights } from '../core/terrain/ground-levels.ts';
import type { Outlook } from '../core/terrain/skyline.ts';
import { unpack } from './draco.ts';
import type { LoadedLandmark } from './landmarks.ts';
import type { LoadedModel } from './model-download.ts';
import { parseModelTile } from './model-tile.ts';

/** 全部贴图的像素数上限；连同逐级缩小的副本，每个像素占显存 5.3 字节，合 128 MB */
const MOST_PIXELS = 24e6;
/** 求平均颜色时，贴图缩小到不超过这么大 */
const SAMPLED = 1024;
/**
 * 楼的正中离眼睛不到这么远时，不用照片：贴图的一个像素约 0.1–0.2 m，近看只剩一片模糊，
 * 低处还印着拍摄时挡在前面的树与邻楼。高楼多半只看得见上部，即使站在楼下也仍用照片。
 */
const CLOSE_M = 100;
/** 比这更远的不会在画面中投下看得清的影子 */
const NEAR_M = 7_500;

/** 由航拍照片裁成的贴图 */
export interface Photo {
  image: ImageBitmap;
  /** 贴图重复排列 */
  repeats: boolean;
  /** 各个朝向的颜色换算为反照率所乘的系数，见 core/buildings/photo-light.ts */
  gains: Float32Array;
}

/** 一组实测的楼；photo 为 null 时外墙与窗户是示意 */
export interface ModelPart extends Omit<ModelShape, 'owners'> {
  photo: Photo | null;
  bounds: Bounds;
}

/** 楼脚随地面下弯，因此与是否计入折射有关 */
type BuildingSite = Point & Outlook;

export interface Models {
  shapes: ModelShape[];
  /** 与 shapes 一一对应 */
  photos: (Photo | null)[];
  /** 名木，以及只供求轮廓的同一批形体 */
  trees: LoneTree[];
  crowns: ModelShape[];
  /** 各栋楼与它的地面高度，相对机位地面，米；序号即 owner */
  towers: Tower[];
  grounds: number[];
  /** 最低与最高处，相对机位地面，米 */
  lowestM: number;
  highestM: number;
  footprints: Footprints;
  /** 地标旁的零碎部件 */
  trimmings: Trimmings;
  /** 画出的地标；依次是 towers 的前几栋，名称也以它们的为准 */
  landmarks: StandingLandmark[];
}

/** heightM 为它的地面相对机位地面的高度，米 */
export interface StandingLandmark extends LoadedLandmark {
  heightM: number;
}

interface House {
  facade: Facade;
  /** 离得太近，外墙改为示意，只取照片的平均颜色 */
  close: boolean;
  /** 贴图中的颜色 */
  colors: FaceColors;
  placement: Placement;
  /** 楼顶的高度，相对机位地面，米 */
  topM: number;
}

/** 使用同一张贴图的三角形 */
interface Group {
  mesh: ModelMesh;
  photo: { blob: Blob; need: PhotoNeed | null } | null;
}

interface Block {
  city: string;
  groups: Group[];
  /** 按 mesh.features 的序号排列；不画的空缺 */
  houses: (House | undefined)[];
}

/** 解开的一块瓦片 */
interface OpenTile {
  city: string;
  groups: { mesh: ModelMesh; blob: Blob | null }[];
  /** 按 mesh.features 的序号排列；不画的空缺 */
  buildings: ({ solid: Solid; groundM: number; id: string; looks: LookTags } | undefined)[];
}

type Building = NonNullable<OpenTile['buildings'][number]>;

/** 一栋楼怎样画；raiseM 为整座城市移动的距离 */
function settle({ solid, groundM, id, looks }: Building, raiseM: number, owner: number): House {
  const { west, east, south, north, areaM2, volumeM3 } = solid;
  const heightM = solid.top - solid.bottom;
  const topM = solid.top + raiseM;
  const facade = isTower(volumeM3, heightM) ? 'blank' : facadeOf(looks, areaM2, 0, heightM);
  const seed = seedOf(id);
  const placement: Placement = {
    center: [(west + east) / 2, (south + north) / 2],
    raiseM,
    baseM: solid.bottom + raiseM,
    groundM,
    floorM: floorHeight(topM - groundM),
    bayM: bayWidth(seed),
    seed,
    tint: paint(wallColor(looks, facade, seed), facade),
    roofTint: paint(roofColor(looks), 'blank'),
    owner,
  };
  const nearest = Math.hypot(Math.max(0, west, -east), Math.max(0, south, -north));
  const close = Math.hypot(nearest, (groundM + topM) / 2) < CLOSE_M;
  return { facade, placement, topM, close, colors: noColors() };
}

/** 解开各块瓦片；相邻城市重复收录的楼只留一栋，solidsOf 见 removeLandmarks */
async function openTiles(
  loaded: LoadedModel[],
  site: BuildingSite,
  levels: LevelHeights[],
  solidsOf: (meshes: ModelMesh[]) => (Solid | undefined)[],
) {
  const seen = new Set<string>();
  const open = async ({ data, city }: LoadedModel): Promise<OpenTile> => {
    const { meshes: packed, center, images, ids, usages } = parseModelTile(data);
    const meshes = await Promise.all(packed.map(unpack));
    for (const mesh of meshes) moveToSite(mesh, center, site);
    const buildings = solidsOf(meshes).map((solid, feature) => {
      const id = ids[feature];
      // 人站在楼里时四面是墙，不如当它不存在
      if (!solid || solid.aroundEye || seen.has(id)) return undefined;
      seen.add(id);
      const looks = { class: usageClass(usages[feature]) };
      return { solid, id, looks, groundM: groundUnder(levels, site, solid) };
    });
    const groups = meshes.map((mesh, i) => {
      const { image } = packed[i];
      return { mesh, blob: image === null ? null : images[image] };
    });
    return { city, groups, buildings };
  };
  const tiles: OpenTile[] = [];
  for (const tile of loaded) {
    try {
      tiles.push(await open(tile));
    } catch (error) {
      // 各座城市的数据由不同的公司制作，不因一块读不懂就全部放弃
      console.warn('一块城市模型无法解读', error);
    }
  }
  return tiles;
}

/** 把各座城市的楼放到地形上，接在已有的 towers 与 grounds 之后 */
function settleTiles(tiles: OpenTile[], towers: Tower[], grounds: number[]) {
  const blocks: Block[] = [];
  for (const own of Map.groupBy(tiles, ({ city }) => city).values()) {
    const raiseM = settlingOf(own.flatMap(({ buildings }) => buildings.filter((each) => !!each)));
    for (const { city, groups, buildings } of own) {
      const houses = buildings.map((building) => {
        if (!building) return undefined;
        const house = settle(building, raiseM, towers.length);
        const { baseM, groundM } = house.placement;
        towers.push({ name: null, heightM: house.topM - Math.max(baseM, groundM), guessed: false });
        grounds.push(groundM);
        return house;
      });
      const needed = (feature: number) => houses[feature]?.close === false;
      blocks.push({
        city,
        houses,
        groups: groups.map(({ mesh, blob }) => ({
          mesh,
          photo: blob && { blob, need: photoNeed(mesh, needed) },
        })),
      });
    }
  }
  return blocks;
}

const canvas = new OffscreenCanvas(SAMPLED, SAMPLED).getContext('2d', { willReadFrequently: true });

/** 累计贴图各处的颜色，再裁去用不到的部分并缩小；scale 为像素数相对所需的比例 */
async function preparePhoto(
  { mesh, photo }: Group,
  houses: Block['houses'],
  scale: number,
): Promise<Omit<Photo, 'gains'> | null> {
  if (!photo) return null;
  if (!canvas) throw new Error('无法创建二维画布');
  const { blob, need } = photo;
  const whole = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
  const sampled = [whole.width, whole.height].map((size) => Math.min(SAMPLED, size));
  canvas.drawImage(whole, 0, 0, sampled[0], sampled[1]);
  const pixels = canvas.getImageData(0, 0, sampled[0], sampled[1]);
  addColors(mesh, pixels, (feature) => houses[feature]?.colors);
  if (!need) {
    whole.close();
    return null;
  }

  const [left, top, right, bottom] = need.crop;
  const [x, y] = [Math.floor(left * whole.width), Math.floor(top * whole.height)];
  const width = Math.min(whole.width, Math.ceil(right * whole.width)) - x;
  const height = Math.min(whole.height, Math.ceil(bottom * whole.height)) - y;
  const shrink = Math.min(1, Math.sqrt((need.pixels * scale) / (width * height)));
  const image = await createImageBitmap(whole, x, y, width, height, {
    resizeWidth: Math.max(1, Math.round(width * shrink)),
    resizeHeight: Math.max(1, Math.round(height * shrink)),
    resizeQuality: 'high',
  });
  cropPhoto(mesh.uvs as Float32Array, [
    x / whole.width,
    y / whole.height,
    (x + width) / whole.width,
    (y + height) / whole.height,
  ]);
  whole.close();
  return { image, repeats: need.repeats };
}

/** 最大的贴图解开后有 268 MB，不能同时处理几张 */
async function preparePhotos(blocks: Block[]) {
  const wanted = blocks
    .flatMap(({ groups }) => groups)
    .reduce((sum, { photo }) => sum + (photo?.need?.pixels ?? 0), 0);
  const scale = Math.min(1, MOST_PIXELS / wanted);
  const photos = new Map<Group, Omit<Photo, 'gains'>>();
  for (const { groups, houses } of blocks)
    for (const group of groups) {
      try {
        const photo = await preparePhoto(group, houses, scale);
        if (photo) photos.set(group, photo);
      } catch (error) {
        // 这几栋的外墙改为示意，不影响其余的
        console.warn('一张城市模型的贴图无法使用', error);
      }
    }
  return photos;
}

/** 由城市模型与地标的精细模型得到可以直接绘制的形体，楼脚立在地形上 */
export async function buildModels(
  loaded: LoadedModel[],
  landmarks: StandingLandmark[],
  site: BuildingSite,
  levels: LevelHeights[],
): Promise<Models> {
  const footprints = new Footprints();
  const trimmings = new Trimmings();
  const [plain, detailed, crowns] = [new ModelBuilder(), new ModelBuilder(), new ModelBuilder()];
  const trees: LoneTree[] = [];
  const drawn: StandingLandmark[] = [];
  const towers: Tower[] = [];
  const grounds: number[] = [];
  /** 近处各栋的地面与顶端，影子只需顾及这些 */
  const near: { groundM: number; topM: number }[] = [];
  for (const standing of landmarks) {
    const { landmark, shape, heightM } = standing;
    const placed = placeLandmark(landmark, shape, site, heightM);
    const { mesh, center, groundM } = placed;
    if (surroundsEye(mesh, site.eyeHeightM)) continue;
    drawn.push(standing);
    const topM = groundM + landmark.heightM;
    for (const [east, north] of landmark.ground?.demolished ?? [])
      trimmings.demolish(center[0] + east, center[1] + north);
    const owner =
      towers.push({ name: landmark.name, heightM: landmark.heightM, guessed: false }) - 1;
    grounds.push(groundM);
    if (Math.hypot(...center) < NEAR_M) near.push({ groundM, topM });
    const isTree = isLoneTree(landmark);
    if (isTree) trees.push(loneTreeOf(landmark, placed));
    (isTree ? crowns : detailed).add(mesh, dressLandmark(landmark, placed, owner));
    for (const plot of footprintOf(landmark, mesh.positions, center)) {
      footprints.fill(plot, owner);
      trimmings.add(plot, owner);
    }
  }
  const tiles = await openTiles(loaded, site, levels, (meshes) =>
    removeLandmarks(meshes, footprints, trimmings, (owner) => towers[owner].heightM),
  );
  const blocks = settleTiles(tiles, towers, grounds);
  for (const { houses } of blocks)
    for (const house of houses)
      if (house) near.push({ groundM: house.placement.groundM, topM: house.topM });
  const prepared = await preparePhotos(blocks);
  const shapes: ModelShape[] = [];
  const photos: Models['photos'] = [];
  for (const own of Map.groupBy(blocks, ({ city }) => city).values()) {
    const gains = photoGains(own.flatMap(({ houses }) => houses.flatMap((house) => house ?? [])));
    for (const { groups, houses } of own) {
      const placements = houses.map((house) => {
        if (!house) return undefined;
        const { colors, facade, placement } = house;
        const wall = meanAlbedo(colors, gains, 'walls');
        const roof = meanAlbedo(colors, gains, 'roof');
        return {
          ...placement,
          ...(wall && { tint: paint(wall, facade) }),
          ...(roof && { roofTint: paint(roof, 'blank') }),
        };
      });
      const keep = (close: boolean) =>
        placements.map((placement, i) => (houses[i]?.close === close ? placement : undefined));
      for (const group of groups) {
        const { mesh } = group;
        footprints.mark(mesh, placements);
        const photo = prepared.get(group);
        plain.add(mesh, photo ? keep(true) : placements);
        if (!photo) continue;
        const builder = new ModelBuilder();
        builder.add(mesh, keep(false));
        shapes.push(builder.finish());
        photos.push({ ...photo, gains });
      }
    }
  }
  return {
    shapes: [...shapes, plain.finish(), detailed.finish()],
    photos: [...photos, null, null],
    trees,
    crowns: trees.length > 0 ? [crowns.finish()] : [],
    towers,
    grounds,
    footprints,
    trimmings,
    landmarks: drawn,
    lowestM: near.reduce((lowest, { groundM }) => Math.min(lowest, groundM), 0),
    highestM: near.reduce((highest, { topM }) => Math.max(highest, topM), 0),
  };
}
