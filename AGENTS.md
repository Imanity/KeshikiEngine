# AGENTS.md

供 agent 阅读的开发须知。这是由机位、时间与相机得出真实画面的渲染库，背景见 [README.zh-CN.md](README.zh-CN.md)。

## 沟通

- **使用中文**与用户对话，文档、提交说明、代码注释也用中文；标识符用英文。
- README 例外：`README.md` 为英文，`README.zh-CN.md` 与 `README.ja.md` 为中文与日文，改动时三份同时更新。
- 有多种做法时给出推荐和理由，不要罗列选项让用户挑。
- 如实汇报：没验证的说没验证，失败的附上输出。

## 开始工作前

- 按任务读对应文档：渲染读 [rendering.md](docs/rendering.md)，流星数量读 [meteors.md](docs/meteors.md)，地标精模读 [landmarks.md](docs/landmarks.md)，新增、摆放地标或与照片对齐用[地标建模技能](.agents/skills/landmark-modeling/SKILL.md)，数据读 [data-sources.md](docs/data-sources.md)，模块边界读 [architecture.md](docs/architecture.md)。
- 路线图与决策记录在 HoshizoraMieru 的 [roadmap.md](https://github.com/Imanity/HoshizoraMieru/blob/main/docs/roadmap.md) 与 [decisions.md](https://github.com/Imanity/HoshizoraMieru/blob/main/docs/decisions.md)。不要重新讨论已定的事项；确有新证据时，先告诉用户再改。

## 完成工作后

- 设计有变时，在同一次改动中更新对应文档；文档与代码不一致视为未完成。
- 新增、修改或重新摆放地标后，按[技能](.agents/skills/landmark-modeling/SKILL.md#8-收尾)的收尾步骤更新[已完成地标的列表](docs/landmark-gallery.md)：每座一张照片与渲染的对比图，附 Tamatamatori 分享链接。列表漏掉一座，测试便不通过。
- 改动会同时影响多个应用：画面或接口有变时，在 HoshizoraMieru 中以 `link:../KeshikiEngine` 实际试过再发布。
- 同一信息只写在一处，其他地方用链接。

## 架构约束

- `src/core` 只放纯函数，不依赖 DOM、three.js 和网络。
- 库不引用界面框架，没有全局的场景；场景与拍摄计划经 `SceneStore` 与 `Host` 由应用传入。
- 外部服务只能经由 `src/data` 访问，并处理超时、缓存和降级。
- 所有图层使用同一套投影函数，不另写投影。
- 天体图层输出物理亮度，不在图层内做色调映射或「调到好看为止」的魔法系数；确需经验系数时集中定义并写明依据。

## 约定

- 内部角度用弧度，方位角从北向东为正，时间用 UTC，坐标用 WGS-84；只在应用的界面边界转换。
- 单位会引起歧义时写进变量名，例如 `focalLengthMm`、`altitudeRad`。
- 天文公式和常数注明出处。凭记忆写的公式必须先核对文献，并用已知值写测试。

## 代码风格

- 简洁优先：能删就删，不为假想的需求预留抽象，出现第三次重复时再提取。
- 一个文件只做一件事，函数短小，命名能说明意图。
- 注释解释「为什么」，不复述代码。
- 不使用 `any`；错误要么处理，要么抛出，不静默吞掉。
- 新增依赖前先说明理由，并确认许可证。

## 视觉

- 视觉改动必须在浏览器中实际查看并截图确认，不能只看代码。演示页用 `pnpm dev` 打开。

## 数据与许可证

- 代码为 PolyForm Noncommercial 1.0.0：源码公开，禁止商用，附加 [NOTICE](NOTICE) 中的署名条款；新增依赖的许可证须与其相容，不得引入 GPL 等要求整体同许可的代码。
- 按**非商业**用途设计，部分数据禁止商用，详见 [docs/data-sources.md](docs/data-sources.md)。
- 新增数据源时在 `docs/data-sources.md` 记录许可证，并在 `src/data/credits.ts` 登记署名。
- 预报、模拟、示意性内容必须让应用能够标明，不能让用户误以为是实况。
- 下载大文件（银河底图 434 MB、光污染图集 653 MB）前先征得用户同意；原始数据不入库。

## 命令

| 命令                            | 作用                                                               |
| ------------------------------- | ------------------------------------------------------------------ |
| `pnpm install`                  | 安装依赖                                                           |
| `pnpm dev`                      | 打开演示页，端口 5173                                              |
| `pnpm check`                    | 格式、静态检查与类型检查                                           |
| `pnpm format`                   | 自动修正格式                                                       |
| `pnpm test`                     | 全部测试；`*.gl.test.ts` 在本机 Chrome 中以软件渲染运行            |
| `pnpm build`                    | 编译到 `dist/`；改动后须重新运行，链接到本仓库的应用才会生效       |
| `pnpm data:stars`               | 由 HYG 星表重新生成 `public/data/stars.bin`                        |
| `pnpm data:faint-stars`         | 由 AT-HYG 星表重新生成 9–11 等的恒星分块；首次下载 70 MB           |
| `pnpm data:scattering`          | 重新计算多次散射表，约 16 秒                                       |
| `pnpm data:milky-way`           | 由 NASA 素材重新生成银河底图；依赖恒星分块                         |
| `pnpm data:h-alpha`             | 由 NSNS 与 Finkbeiner 重新生成 Hα 底图；首次下载约 180 MB          |
| `pnpm data:survey-maps`         | 由 DSS 重新生成底片底色、恒星比例与星云图；依赖银河与 Hα 底图      |
| `pnpm data:showpieces`          | 由 SDSS 重新生成过曝天体的替代影像；依赖恒星分块，首次下载约 90 MB |
| `pnpm data:light-pollution`     | 由 New World Atlas 2015 重新生成光污染分块；需先手动下载 653 MB    |
| `pnpm data:high-rises`          | 由 OpenStreetMap 重新整理全球高楼的清单；首次约 5 分钟             |
| `pnpm data:landmarks`           | 由 Blender 导出的 GLB 重新生成地标精模，见 docs/landmarks.md       |
| `pnpm data:catalog`             | 由 OpenNGC 与 HYG 重新生成搜索目录                                 |
| `pnpm data:constellations`      | 由 Stellarium 重新生成星座连线                                     |
| `pnpm data:moon`                | 由 NASA 素材重新生成月面贴图                                       |
| `pnpm data:horizons`            | 由 JPL Horizons 重新生成星历测试的参考值                           |
| `pnpm calibrate:dss`            | 重现 DSS 影像的亮度与光晕标定                                      |
| `pnpm calibrate:h-alpha`        | 重新计算各类相机对 Hα 的响应                                       |
| `pnpm calibrate:ground-imagery` | 重现地表影像的反射率标定；首次下载约 80 MB                         |

`tools/` 由 Node 直接运行 TypeScript，因此其中以及它引用的 `src/core` 文件，不能使用参数属性、枚举等需要编译的语法。各处的相对导入都写 `.ts` 后缀，编译时改为 `.js`。下载内容缓存在 `.cache/`，不入库。

测帧率要用独立的 Chrome 窗口：后台标签页会被浏览器节流，数据不可信。

## 提交

- 仅在用户要求时提交或推送。
- 一次提交只做一件事，说明写清「为什么」。
