# KeshikiEngine

[English](README.md) | **简体中文** | [日本語](README.ja.md)

给定机位、时间与相机，得出那里真实的画面：星空与银河、日月食、大气与晨昏、真实地形与积雪、水面、树林、建筑、道路与桥梁、天气与光污染。由 [HoshizoraMieru](https://github.com/Imanity/HoshizoraMieru) 拆分而来，与 [Tamatamatori](https://github.com/Imanity/Tamatamatori) 等拍摄规划应用共用。

知名的地标按照片与实测数据逐座建模，[已完成的地标](docs/landmark-gallery.md)逐座列出照片与渲染的对比，并附 Tamatamatori 中同一机位的链接。

全部在浏览器中以 WebGL2 渲染，不需要后端；其中的天文与光学计算（`keshiki-engine/core/*`）也可在 Node 中使用。

## 使用

以 Release 中的文件为依赖，并在 Vite 中加上插件：

```ts
// vite.config.ts
import { keshikiEngine } from 'keshiki-engine/vite';

export default { plugins: [keshikiEngine()] };
```

```ts
import { SkyEngine } from 'keshiki-engine/engine';
import { runScene } from 'keshiki-engine/state/run-scene';
import { initialScene } from 'keshiki-engine/state/scene';
import { singleCamera } from 'keshiki-engine/state/single-camera';
import { createStore } from 'zustand/vanilla';

const scene = createStore(() => initialScene({ name: '猫鼻梁', latitude, longitude })); // 弧度
runScene(scene);
new SkyEngine(container, scene, singleCamera(scene, camera, aim), onLost);
```

完整的例子见 [demo/main.ts](demo/main.ts)，接口与边界见[架构](docs/architecture.md#边界)。应用必须显示 `keshiki-engine/data/credits` 中登记的来源，以及[许可证](#许可证)要求的署名。

## 开发

需要 Node 24 与 pnpm。

```sh
pnpm install
pnpm dev
```

然后打开 http://localhost:5173 查看演示页，机位、时间与相机由网址参数给出。全部命令见 [AGENTS.md](AGENTS.md#命令)。

## 许可证

源码公开，但**禁止商业使用**。代码采用 [PolyForm Noncommercial 1.0.0](LICENSE) 许可证，并附加 [NOTICE](NOTICE) 中的署名条款：

- **仅限非商业使用**：可以为非商业目的使用、修改和再分发，例如个人项目、学习与研究，以及慈善组织、学校和公共机构的使用。不得出售、用于收费的产品或服务，或作其他商业用途。
- **须署名**：分发时附上 `LICENSE` 与 `NOTICE`，保留版权声明，并在应用的“关于”等位置显示：

  > Powered by [KeshikiEngine](https://github.com/Imanity/KeshikiEngine), Copyright (C) 2026 Imanity, PolyForm Noncommercial 1.0.0

- **须注明修改**：修改过的版本要写明与原版不同。

0.24.0 及更早的版本以 MIT 发布，那些版本的授权不变。以上为概述，以许可证原文为准。

### 数据

**数据不在代码许可证之内**，各依原许可证，其中一部分仅限非商业使用：

- `public/data/stars.bin` 与 `stars/` 由 [HYG](https://codeberg.org/astronexus/hyg) 与 [AT-HYG](https://codeberg.org/astronexus/athyg) 生成，沿用 CC BY-SA 4.0。
- `public/data/catalog.json` 由 HYG、[OpenNGC](https://github.com/mattiaverga/OpenNGC) 与 [Stellarium](https://github.com/Stellarium/stellarium) 的中国星官数据生成，日文名出自[维基数据](https://www.wikidata.org)（CC0），沿用 CC BY-SA 4.0。
- `public/data/constellations.json` 由 Stellarium 的 modern 星座连线生成，沿用 CC BY-SA 4.0。
- `public/data/dss-plate.jpg`、`dss-resolved.jpg`、`nebulae.jpg` 由 DSS 影像生成，沿用 CC BY-NC-SA 4.0，**仅限非商业使用**。
- `public/data/h-alpha.jpg` 由 [NSNS DR0.2](https://www.simg.de/nebulae3/dr0_2)（CC BY-NC-SA 4.0）与 [Finkbeiner 2003](https://faun.rc.fas.harvard.edu/dfink/skymaps/halpha/) 的 Hα 图生成，经 CDS 的 HiPS（后者为 ODbL-1.0）取得，**仅限非商业使用**，使用时须署名两者。
- `public/data/showpieces/` 由 SDSS DR9 生成，经 CDS 的 HiPS（ODbL-1.0）取得，使用时须署名 SDSS。
- `public/data/milky-way.jpg`、`moon-albedo.jpg`、`moon-slope.jpg` 由 NASA/GSFC Scientific Visualization Studio 的素材生成，使用时须署名。
- `public/data/light-pollution/` 由 Falchi 等 2016 的 [New World Atlas](https://doi.org/10.5880/GFZ.1.4.2016.001) 生成，沿用 CC BY-NC 4.0，**仅限非商业使用**，使用时须同时引用数据集与[论文](https://doi.org/10.1126/sciadv.1600377)。
- `landmarks/` 与 `public/data/landmarks/` 由 Tamatamatori 与本仓库制作，按 CC BY 4.0 提供；其中的礁石与灯台另含静冈县与新西兰土地信息局的数据（同为 CC BY 4.0），使用时须一并署名，见[地标精模](docs/landmarks.md)。
- 运行时访问的影像、地形、地表影像、建筑、积雪、潮汐与天气服务见[数据源](docs/data-sources.md)，其中也有仅限非商业使用的。
