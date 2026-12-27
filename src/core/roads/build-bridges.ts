import type { LandmarkDeck } from '../buildings/landmark.ts';
import type { Point } from '../photometry/pollution-atlas.ts';
import { eastNorthOf } from '../terrain/geodesy.ts';
import { type LevelHeights, smoothGroundAt } from '../terrain/ground-levels.ts';
import { fromMercator } from '../terrain/mercator.ts';
import { earthCurve, type Outlook } from '../terrain/skyline.ts';
import { addBridge, type Emit } from './bridge-shape.ts';
import type { BridgeTower } from './bridge-towers.ts';
import { addCableBridges, type BridgeLights } from './cable-shape.ts';
import { deckHeights } from './deck-heights.ts';
import { addPost, lampsOnDeck, POSTS_WITHIN_M } from './lamp-posts.ts';
import { carriedNodes, lampsOnLandmark, uncarried } from './landmark-decks.ts';
import { findMainSpans, raisedDecks } from './main-spans.ts';
import type { MapLine, RoadLine } from './road-line.ts';
import { findSpans } from './spans.ts';
import { isLitRoad, type Lamp, lampKindOf, roadDensity } from './street-lamps.ts';

/** 查找某处的桥面时，最远看这么远的节点，米 */
const BESIDE_M = 30;

/** 四周的路、河流的中线与桥塔 */
export interface RoadsAround {
  lines: RoadLine[];
  rivers: MapLine[];
  towers: BridgeTower[];
}

/** 某处，相对机位，米 */
interface Place {
  x: number;
  y: number;
}

/** 一座自带桥面的地标；heightM 为它的地面相对机位地面的高度 */
interface StandingDeck extends Point {
  deck: LandmarkDeck;
  heightM: number;
}

/** 算出机位四周各座桥的位置与高度。坐标以机位的地面为原点；landmarks 中的桥已有模型，地图上的同一段不再画 */
export function layOutBridges(
  { lines, rivers, towers }: RoadsAround,
  site: Point & Pick<Outlook, 'refraction'>,
  levels: LevelHeights[],
  landmarks: StandingDeck[] = [],
) {
  const { nodes, spans } = findSpans(lines, site.latitude, rivers);
  const positions = nodes.map(({ x, y }) => fromMercator(x, y));
  const grounds = positions.map((position) => smoothGroundAt(levels, ...position));
  const toLocal = eastNorthOf(site);
  const curve = earthCurve(site);
  const sunk = ({ x, y }: Place) => (x * x + y * y) * curve;
  const places = positions.map(([latitude, longitude]): Place => {
    const [x, y] = toLocal({ latitude, longitude });
    return { x, y };
  });
  const mainSpans = findMainSpans(
    { nodes, spans },
    places,
    towers.map((tower) => {
      const [x, y] = toLocal(tower);
      return { ...tower, x, y, ground: smoothGroundAt(levels, tower.latitude, tower.longitude) };
    }),
  );
  const modelled = landmarks.map(({ deck, heightM, ...at }): LandmarkDeck => {
    const [east, north] = toLocal(at);
    return { ...deck, line: deck.line.map(([x, y, z]) => [x + east, y + north, z + heightM]) };
  });
  const carried = carriedNodes({ nodes, spans }, places, modelled);
  const raised = new Map([...raisedDecks(mainSpans), ...carried]);
  const heights = deckHeights(nodes, grounds, raised);
  const points = places.map((place, i) => {
    const drop = sunk(place);
    return { ...place, z: heights[i] - drop, ground: grounds[i] - drop, hung: raised.has(i) };
  });
  const pylons = [...new Set(mainSpans.flatMap(({ from, to }) => [from, to]))];
  for (const pylon of pylons) pylon.ground -= sunk(pylon);

  const decks = points.filter((_, i) => !nodes[i].onFoot);
  const deckAt = (x: number, y: number) => {
    let [nearest, z] = [BESIDE_M, null as number | null];
    for (const deck of decks) {
      const distance = Math.hypot(deck.x - x, deck.y - y);
      if (distance < nearest) [nearest, z] = [distance, deck.z];
    }
    return z;
  };
  return {
    /** 大桥的桥塔 */
    pylons,
    /**
     * 画成三角形；isBuilt 为某处的桥塔是否已按地图画出，topM 为塔高。
     * 返回桥面上的路灯，高度相对机位的地面
     */
    draw(
      emit: Emit,
      isBuilt: (place: Place, topM: number) => boolean,
      lights: BridgeLights,
    ): Lamp[] {
      const densityAt = roadDensity(lines, site.latitude);
      const lamps: Lamp[] = [];
      for (const span of spans) {
        const middle = nodes[span.nodes[span.nodes.length >> 1]];
        // 大桥上总有灯，其余的与地面上的路相同
        const lit =
          lampKindOf({ ...span, deckLayer: 1 }) === 'main' &&
          (span.nodes.some((i) => points[i].hung) || isLitRoad(densityAt([middle.x, middle.y])));
        for (const piece of uncarried(span.nodes, carried)) {
          const passed = piece.map((i) => points[i]);
          addBridge(emit, passed, span, lit);
          if (!lit) continue;
          for (const lamp of lampsOnDeck(passed, span.halfWidthM)) {
            if (Math.hypot(lamp.x, lamp.y) < POSTS_WITHIN_M) addPost(emit, lamp);
            lamps.push(lamp);
          }
        }
      }
      for (const lamp of modelled.flatMap(lampsOnLandmark))
        lamps.push({ ...lamp, z: lamp.z - sunk(lamp) });
      addCableBridges(emit, mainSpans, deckAt, isBuilt, lights);
      return lamps;
    },
  };
}
