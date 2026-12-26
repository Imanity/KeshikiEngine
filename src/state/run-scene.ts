import { runAurora } from './aurora.ts';
import { runBuildings } from './buildings.ts';
import { runForest } from './forest.ts';
import { runLightPollution } from './light-pollution.ts';
import { runPreload } from './preload.ts';
import { runRoads } from './roads.ts';
import type { SceneStore } from './scene.ts';
import { runSeason } from './season.ts';
import { runSkyObjects } from './sky-objects.ts';
import { runSnow } from './snow.ts';
import { runSolarFlux } from './solar-flux.ts';
import { runSwell } from './swell.ts';
import { runTerrain } from './terrain.ts';
import { runWater } from './water.ts';
import { runWeather } from './weather.ts';

const SERVICES = [
  runTerrain,
  runBuildings,
  runRoads,
  runForest,
  runSnow,
  runSeason,
  runWater,
  runLightPollution,
  runWeather,
  runSwell,
  runAurora,
  runSolarFlux,
  runPreload,
  runSkyObjects,
];

/** 随机位与时间载入场景的各项内容，返回停止函数。 */
export function runScene(scene: SceneStore) {
  const stops = SERVICES.map((run) => run(scene));
  return () => {
    for (const stop of stops) stop();
  };
}
