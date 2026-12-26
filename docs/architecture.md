# 架构设计

## 边界

库负责「由机位、时间与相机得出画面」，应用负责界面、规划与保存。两者之间只有两个接口：

- **`SceneStore`**（`state/scene.ts`）：场景的存储，由应用建立后传入。接口与 Zustand 一致，应用的状态可以是 `SceneState` 的超集。库中没有全局的场景；但各类下载缓存与建筑的 Worker 由整个页面共用，同时开多个画面没有试过。
- **`Host`**（`state/host.ts`）：应用告诉引擎要画哪些画框、叠加哪些流星；引擎把用户在画面上的调整交回应用。只有一台相机时，用现成的 `singleCamera`。应用自行处理拖动与缩放时，以 `{ interactive: false }` 创建引擎，它便不响应任何操作。

```mermaid
flowchart TD
  app["应用"] -->|SceneStore、Host| engine["engine：渲染图层与着色器"]
  app -->|SceneStore| services["state：随场景运行的载入"]
  engine --> data["data：天气、瓦片、星表"]
  services --> data
  services --> core["core：天文、光度、光学"]
  engine --> core
  data --> core
  tools["tools：构建期数据处理"] -.->|生成静态文件| data
```

箭头表示「依赖」。约束：

1. **`core` 是纯函数**，不依赖 DOM、three.js 或网络，可以在 Node 中直接使用。
2. **外部服务只能经由 `data` 访问**，每个来源一个 provider，负责缓存、超时与降级；署名统一登记在 `data/credits.ts`，由应用显示。
3. **库不引用任何界面框架**，也不自行持久保存用户的内容。

## 目录

```
src/
  core/
    aurora/       地磁坐标与磁地方时、极光带的边界与能否看到、Kp 预报的解析，极光的颜色、强度与高度
    astro/        坐标变换、日月行星、日食与月食、彗星、空间站及其过境、天体的升落与轨迹、夜间事件、大气折射、三种语言的名称
    layout/       标注避让
    time/         机位时区与当地时间
    terrain/      地面轨迹、各级高程、天际线、地表影像的选取与细节、积雪的拼合、雪线与其后的变化，当季的地表颜色
    photometry/   散射与消光、沙尘、天空状态、月影与地影、夜天光、太阳活动与气辉、银河与 DSS 标定、相机对 Hα 的响应、圆面亮度、极限星等、曝光、光污染、云的受光
    optics/       投影、相机视场与快门建议，运动与失焦留下的痕迹
    meteors/      流星雨参数、流星率、相机的感光极限、随机模拟与轨迹
    water/        潮汐的调和分析与推算、波浪、涌浪与白沫、雨点激起的细波、粗糙水面的反射，地面潮湿后的反照率
    buildings/    建筑的轮廓、屋顶与形体，地标的精细模型与占地，高度的估计，外墙与窗灯，天际轮廓与疏密，远处的高楼，天体被哪栋楼挡住；实测模型的选取、放置与照片的受光
    forest/       林地与林冠的高度、林型、在何处种树、树形、落叶的时节、林中的光线，树梢的轮廓
    roads/        道路的宽度与种类、道路贴图，桥在何处相接与落地、桥面的高度与形体，大桥的桥塔、主跨与缆索，路灯的位置与照度
    weather/      预报与历史云量的解析、云层的高度与形状、雨滴与雪片的大小和速度，地面的干湿与影像之后的新雪，雷暴的时段，虹与晕的位置
  data/           hips / stars / catalog / constellations / comets / stations / images / terrain / vector-tiles / peaks / water / tide、swell（marine）/ buildings（building-tiles、high-rises；building-models、model-download、model-tile、draco：实测的城市模型；landmarks：地标的精细模型）/ roads、bridges（road-tiles）/ forest（forest-tiles：林地、含树冠的高程、林型）/ light-pollution / weather / aurora（地磁活动）/ solar-flux（太阳活动）/ snow、season（当季的地表颜色；sentinel、geotiff）/ ground-imagery（mosaic-tiles）/ assets（随库发布的数据）/ credits（署名）
                  place-cache、queue：供应用离线保存
  engine/
    layers/       每个图层一个文件
    annotations/  画在二维画布上的标注与画框，每类一个文件
    shaders/      GLSL；与 core 对应的公式由 *.gl.test.ts 校验一致
  state/          scene（场景）与 host（拍摄计划的接口）；run-scene 启动随场景运行的服务：地形、水面与潮汐、涌浪、建筑、道路、树林、积雪、当季的颜色、光污染、天气、地磁活动、太阳活动与目录的载入、四周内容的预载
  vite-plugin.ts  应用的构建插件
demo/             演示页，也是最小的用法
landmarks/        地标的建模脚本与登记，见 landmarks.md
.agents/skills/   供 agent 使用的技能；.claude/skills/ 只有指向它的链接
tools/            生成静态数据的脚本、标定脚本；build.ts 编译到 dist/
public/data/      处理后的静态数据
docs/
```

## 核心数据流

```mermaid
flowchart LR
  input["机位、时间、视角、开关"] --> scene["SceneState"]
  scene --> frame["FrameState（每帧快照）"]
  frame --> layers["各图层 update"]
  layers --> hdr["HDR 缓冲"]
  hdr --> bloom["光晕"]
  bloom --> tone["曝光与色调映射"]
  tone --> overlay["标注与画框"]
```

- `SceneState`：场景的唯一事实来源，由应用读写。
- `place` 与 `home`：前者是人在哪里，后者是四周的数据围绕何处载入。用 `moveTo` 移动：离 `home` 不到 300 m 时只换 `place` 并重看一遍天际线，不重新下载；再远才换 `home`。直接改 `place` 不会触发载入。
- `strolling`：正在行走。`moveTo` 的第三个参数为 `true` 时只重算天际线，建筑、积雪与影像的选取等停下再更新，停下时须再以 `false` 调用一次。画面由哪里看出去见 `FrameState.vantage`，它逐帧跟着 `place`，不等天际线算完。
- `Outlook`：怎样望出去，即眼睛离地多高（0.1–200 m）、是否计入大气折射。`SceneState.outlook` 是想要的，`TerrainState.outlook` 是现有的天际线所用的；`siteOf` 与各图层一律取后者，天空与地面才会同时改变。两者是同一个对象时即已停下，见 `isLookSettled`。
- `FrameState`：每帧由 `SceneState` 派生的只读快照，包含天球旋转矩阵、日月位置、天空亮度参数。各图层只读它，不各自重复计算。
- `SkyUniforms`：折射、消光、天空亮度等着色器参数，每帧更新一次，由所有材质共享同一份。物理常数由 TypeScript 注入 GLSL，不在两处各写一遍。
- `SkyView`：每帧为太阳和月亮各生成一张天空散射查找表，供天空、地景与图层取用。
- 标注文字画在 WebGL 之上的二维画布里，不受曝光影响，也不占用 React 渲染。应用把各面板占用的区域写入 `SceneState.panels`，标注据此避开。
- `SkyObject`：恒星、深空天体、日月行星、彗星与银心的统一接口，给出名称以及任意时刻的方向、星等与距离。搜索、飞往、标注、点选和信息卡都只依赖它。
- 高程瓦片的下载、解码与天际线计算，地表影像的解码，水面范围与道路的描绘，建筑与桥的形体，积雪的拼合与推算，以及云的形状，都在 Web Worker 中生成，不阻塞画面。
- 建筑是独立的图层，与地面以真实的深度互相遮挡。地面与建筑都要画的影子、疏密与路灯写在 `SkyUniforms` 与 `shaders/daylight.glsl` 中，两者共用。标注的遮挡、升落时刻与测光不读取画面，而是用 Worker 一并算出的天际轮廓 `Silhouette`。
- 地形与建筑的高度都以**机位的地面**为零点，由着色器减去眼睛离地的高度。因此改变高度时不必重新下载或传送地形，只由现有的地形重算天际线（0.04–0.2 秒）。常驻的 `lookout.worker.ts` 留着一份地形，拖动高度或行走时一次接一次地重算，每次取最新的位置与高度；影像、积雪与建筑等停下来才更新。
- 地形与建筑互相依赖：楼脚立在地形上，地形又要按建筑抹平。先画原来的地形；建筑的 Worker 收到各级高程后，把抹平的地形与建筑一起交回，由 `state/buildings.ts` 同时换上。
- 有实测模型的地方，同一个 Worker 接着下载模型，再交回第二份完整的建筑，天际轮廓与楼名一并更新；任何一步失败，第一份仍然有效。图层只管新旧两份的交替，不区分来源。
- 树要避开楼与路，所以最后才种：地形、建筑与道路就绪后，`forest.worker.ts` 交回树的位置、抬到林冠的地面，以及计入树木的天际线，由 `state/forest.ts` 一起换上。`TerrainState.ground` 因此有两份高程：`levels` 是人与楼站立的地面，`surface` 是画出来的地面。关掉树林只换回前者，不重新下载。
- 投下影子的各类东西实现 `Caster`（`engine/shadows.ts`），画在同一组深度图里，地面、建筑与树共用。
- 桥与建筑由同一个 Worker 画出、一同交回，因为两者都要立在抹平后的地形上，桥塔也要避开地图上已有的塔身。地面上的路另由 `roads.worker.ts` 描成贴图，不等建筑。两者共用建筑的开关与浏览器缓存中的瓦片。
- 水面归入地面图层：是水、是雪还是岩石，在同一个像素里按比例混合。倒影中的天空由 `engine/mirror.ts` 在主画面之前单独画一遍，用的是同一批天体图层。
- 光污染与云写入 `SkyConditions`，天空亮度、自动曝光、地面照明与肉眼可见的星等都由它推出，不需要各自处理。
- 画面的视角统一由 `engine/viewpoint.ts` 给出：浏览时来自 `SceneState.pointing`，取景器中来自 `Host` 给出的相机指向与焦距，照片占窗口的比例由 `finderFill` 决定，为 1 时铺满。平移与缩放也经由它写回对应的一方。

图层接口保持最小：

```ts
interface SkyLayer {
  readonly pass: 'celestial' | 'overlay'; // 前者计入曝光，后者（网格）不计
  readonly object: Object3D;
  update(frame: FrameState): boolean; // 返回 true 表示动画未结束
  dispose(): void;
}
```

新增功能通常等于新增一个图层加一个开关，不需要改动已有图层。

## 统一投影

球极投影和直线投影都等价于**从球心后方 k 处透视单位球**，所以全项目只有一个投影，由参数 k 控制：

- **浏览**（k = 1）：球极投影，广角不会严重拉伸，可以看到完整的银河拱桥。
- **取景**（k = 0）：直线投影，与普通镜头一致，边缘拉伸也与实拍相同。
- 两者之间改变 k 即可连续过渡，进出取景器时即如此。
- **鱼眼镜头**（k = 1 + √2）：与等立体角投影相差不到 1.6%，只用来计算画框与流星数量，画面本身不用它显示，见 [shooting-planner.md](https://github.com/Imanity/HoshizoraMieru/blob/main/docs/shooting-planner.md#自动生成)。

实现上只需把 three.js 的透视相机放到视线后方 k 处（`engine/sky-camera.ts`），天球上的顶点使用普通矩阵即可，由 GPU 正确裁剪和插值。逐像素图层（网格、大气）使用反投影 `unproject`，GLSL 与 TypeScript 各一份，由 `projection.gl.test.ts` 在真实浏览器中校验一致。

星点使用实例化四边形，而不是 `gl.POINTS`，避免靠近屏幕边缘时整点消失。

最小视场为 0.1°，足以看清行星圆面，此时单精度误差小于 0.1 像素（有测试保证），因此不需要视线相对坐标。

## 坐标与时间约定

- 天体位置以 J2000（ICRS）为内部基准。**渲染的世界坐标是地平坐标**：x 东、y 北、z 天顶。恒星与影像在着色器中由一个旋转矩阵（岁差、章动、恒星时）转到地平坐标，再加大气折射。
- 方位角从北向东为正。角度在 `core` 内部一律使用弧度，只在界面边界转换。
- 内部时间一律为 UTC；**显示使用机位所在时区**，而不是浏览器时区。
- 经纬度一律为 WGS-84。`Site.elevationM` 是**眼睛**的海拔，`TerrainState.elevationM` 是机位**地面**的海拔。

## 编译与发布

`pnpm build` 逐文件编译到 `dist/`，不预先打包，理由见 [决策 D99](https://github.com/Imanity/HoshizoraMieru/blob/main/docs/decisions.md)。Worker、着色器与静态数据由应用的 Vite 处理，因此应用必须加上 `keshiki-engine/vite` 插件：

- 开发时在 `/data/` 提供静态数据，构建时写入产物的 `data/`；
- 库本身不经预打包，否则 `new Worker(new URL(…))` 会找不到文件；它的依赖仍然预打包。

发布时推送与 `package.json` 版本一致的标签（例如 `v0.1.0`），由 GitHub Actions 检查、打包，并附在 Release 上。应用以该文件的网址为依赖，因此版本是锁定的。
