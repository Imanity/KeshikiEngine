import air from '../shaders/air.glsl?raw';
import daylight from '../shaders/daylight.glsl?raw';
import groundWeather from '../shaders/ground-weather.glsl?raw';
import lamps from '../shaders/lamps.glsl?raw';
import snowfall from '../shaders/snow.glsl?raw';
import terrain from '../shaders/terrain.glsl?raw';
import fragmentShader from '../shaders/tree.frag.glsl?raw';
import cover from '../shaders/tree-cover.glsl?raw';
import underTrees from '../shaders/under-trees.glsl?raw';
import { GLSL } from '../sky-uniforms.ts';
import { PORTRAIT_DEFINES } from '../tree-atlas.ts';
import { ROAD_DEFINES } from './road-uniforms.ts';
import { SEASON_DEFINES } from './season-uniforms.ts';
import { SNOW_DEFINES } from './snow-uniforms.ts';
import { TERRAIN_DEFINES } from './terrain-uniforms.ts';

/** 树林与名木共用的片元着色器 */
export const TREE_DEFINES = {
  ...TERRAIN_DEFINES,
  ...SNOW_DEFINES,
  ...ROAD_DEFINES,
  ...SEASON_DEFINES,
  ...PORTRAIT_DEFINES,
};
/** 树上受到的光 */
export const TREE_LIGHT = [daylight, groundWeather, snowfall, lamps].join('\n');
export const TREE_COLOR = [
  GLSL.clouds,
  GLSL.view,
  terrain,
  cover,
  daylight,
  underTrees,
  air,
  groundWeather,
  snowfall,
  lamps,
  fragmentShader,
].join('\n');
export const TREE_DEPTH = [
  GLSL.constants,
  terrain,
  cover,
  // 第四通道决定多重采样中盖住几个，因此只写深度时也要给出
  'out vec4 color;\nvoid main() { color = vec4(foliageSeen().a); }',
].join('\n');
