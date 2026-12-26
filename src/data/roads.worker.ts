import { drawRoads, ROAD_ZOOMS, type RoadLevel, roadWindow } from '../core/roads/road-map.ts';
import { groundLines } from '../core/roads/spans.ts';
import { metersPerPixel } from '../core/terrain/mercator.ts';
import { retry } from './retry.ts';
import { loadRoadLines } from './road-tiles.ts';
import type { RoadReply, RoadRequest } from './roads.ts';

const send = (reply: RoadReply, transfer: Transferable[] = []) =>
  self.postMessage(reply, { transfer });

async function load(request: RoadRequest): Promise<RoadLevel[]> {
  const { latitude, longitude, marginM = 0 } = request;
  const windows = ROAD_ZOOMS.map((zoom) => roadWindow(latitude, longitude, zoom));
  const [farthest] = windows.slice(-1);
  const radiusM = (farthest.size / 2) * metersPerPixel(latitude, farthest.zoom);
  const { lines } = await retry(() =>
    loadRoadLines(request, radiusM + marginM, (progress) => send({ progress })),
  );
  const flat = groundLines(lines, latitude);
  return windows.map((window) => drawRoads(window, flat, latitude));
}

self.onmessage = async ({ data }: MessageEvent<RoadRequest>) => {
  try {
    const levels = await load(data);
    send(
      { levels },
      levels.flatMap(({ window: _, ...layers }) =>
        Object.values(layers).map(({ buffer }) => buffer),
      ),
    );
  } catch (error) {
    send({ error: String(error) });
  }
};
