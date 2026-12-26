import { drawRoads, ROAD_ZOOMS, roadWindow } from '../core/roads/road-map.ts';
import { groundLines } from '../core/roads/spans.ts';
import { drawLampLight, lampsAlong, packLights, roadDensity } from '../core/roads/street-lamps.ts';
import { metersPerPixel } from '../core/terrain/mercator.ts';
import { retry } from './retry.ts';
import { loadRoadLines } from './road-tiles.ts';
import type { RoadReply, RoadRequest, Roads } from './roads.ts';

const send = (reply: RoadReply, transfer: Transferable[] = []) =>
  self.postMessage(reply, { transfer });

async function load(request: RoadRequest): Promise<Roads> {
  const { latitude, longitude, marginM = 0 } = request;
  const windows = ROAD_ZOOMS.map((zoom) => roadWindow(latitude, longitude, zoom));
  const [farthest] = windows.slice(-1);
  const radiusM = (farthest.size / 2) * metersPerPixel(latitude, farthest.zoom);
  const { lines } = await retry(() =>
    loadRoadLines(request, radiusM + marginM, (progress) => send({ progress })),
  );
  const flat = groundLines(lines, latitude);
  const site = { latitude, longitude };
  const lamps = lampsAlong(flat, site, roadDensity(lines, latitude));
  const levels = windows.map((window) => ({
    ...drawRoads(window, flat, latitude),
    lampLight: drawLampLight(window, lamps, latitude),
  }));
  return { levels, lamps: packLights(lamps), site };
}

self.onmessage = async ({ data }: MessageEvent<RoadRequest>) => {
  try {
    const roads = await load(data);
    const layers = roads.levels.flatMap(({ window: _, ...level }) => Object.values(level));
    send(
      { roads },
      [roads.lamps, ...layers].map(({ buffer }) => buffer as ArrayBuffer),
    );
  } catch (error) {
    send({ error: String(error) });
  }
};
