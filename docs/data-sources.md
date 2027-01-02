# 数据源

标「已实测」的结论来自在开发机上的请求结果，最初的评估日期为 2026-12-22。

**只能用于非商业用途**：深空影像、地表影像、光污染图集与天气接口的免费条款都限制商用。

## 运行时直接访问（已实测可跨域）

| 用途                   | 来源                                                                             | 许可证 / 限制                                                                      | 实测                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 深空彩色影像           | DSS2 color HiPS，全天，最高 9 级（约 0.8″/px）                                   | HiPS 为 ODbL-1.0；**底层 DSS 为 CC BY-NC-SA 4.0**                                  | CDS 约 1.1–1.4 s/张；IRSA 镜像约 0.7 s/张；ESAC 约 2.1–2.5 s/张                                            |
| 更高分辨率影像（可选） | Pan-STARRS DR1 color HiPS，约 0.2″/px                                            | ODbL-1.0，覆盖 78% 天区，缺南天                                                    | 可用                                                                                                       |
| 云量、雨雪、雷暴等预报 | Open-Meteo Forecast，低/中/高云分层与 1000–500 hPa 各等压面，16 天               | 免费版仅限非商业；每天 < 10,000 次；数据 CC BY 4.0，需署名                         | 约 2 s；末尾数小时可能没有云量；等压面的云量常与低云量矛盾；雷暴漏报很多                                   |
| 近来的雨雪与蒸散       | Open-Meteo Forecast，雨雪、气温、零度层、参考蒸散量，47 天                       | 同上；6 个变量，约合 3.4 次请求                                                    | 零度层在严寒时可能为 0 或负数；载入失败时，地面按干燥、没有新雪显示                                        |
| 雪深                   | Open-Meteo Forecast；90 天以前的用 Archive（ERA5-Land，约 0.1°）                 | 同上；1 个变量，45 天                                                              | 约 0.5–1 s；预报越过此刻后会换模式，雪深突变，只用到此刻为止；载入失败时积雪停留在看清的那天               |
| 气溶胶与沙尘           | Open-Meteo Air Quality（CAMS）：光学厚度、沙尘与 PM2.5 的近地面浓度              | 同上                                                                               | 约 1.1 s；只到 4–5 天后                                                                                    |
| 历史云量               | Open-Meteo Archive（ERA5）                                                       | 同上；短时间内请求过多会返回 429                                                   | 十年按年并行请求约 1–3 s，整段请求约 10 s                                                                  |
| 彗星轨道根数           | MPC `CometEls.txt`                                                               | 需署名 MPC                                                                         | 约 168 KB，3.3 s；约 950 颗，每天更新。载入失败时用上次下载的内容                                          |
| 地磁活动               | NOAA SWPC 的 Kp 预报（三小时一段，前 7 天至后 3 天）与 27 天展望（每天的最大值） | 美国政府作品，公有领域                                                             | 约 7 KB 与 2 KB；每小时更新；展望载入失败时只用三天的预报，都失败时不画极光                                |
| 太阳活动               | NOAA SWPC 逐月的射电流量：2004 年 10 月至上月的实测，此后约四年的预测            | 美国政府作品，公有领域                                                             | 约 513 KB 与 17 KB；每月更新；载入失败时气辉按活动低年计                                                   |
| 空间站轨道根数         | CelesTrak 的空间站一组，OMM 格式的 JSON                                          | 免费使用；**两小时内不得重复下载**，否则拒绝访问                                   | 每两小时更新；载入失败时用上次下载的内容                                                                   |
| 地形高程               | Mapterhorn 瓦片（Terrarium 编码，512 px）                                        | 汇集 151 个开放许可的来源，署名 © Mapterhorn                                       | 20 张共 3.4 MB，约 0.13 s；AWS Terrarium 约 1.2 s                                                          |
| 积雪                   | Copernicus Sentinel-2 L2A 的地物分类（20 m）                                     | 免费开放，须注明「Contains modified Copernicus Sentinel data [年份]」              | 每个机位 0.4–3.5 MB、约 10–140 次请求，5–15 s；中国约 2020 年起有，欧洲与日本 2018 年起                    |
| 地表影像               | EOxCloudless 2020（Sentinel-2 无云合成，约 10 m）                                | **CC BY-NC-SA 4.0**，须署名 EOX 与哥白尼数据                                       | 每个机位 47–195 块、0.4–1.8 MB；约 2 s 铺满画面，全部载完约需 3–20 s；几百块中偶有一块解不开，重新下载即可 |
| 当季的地表颜色         | Sentinel-2 L2A 的真彩图与地物分类，取 160 m 一级                                 | 与积雪相同                                                                         | 每个机位 1–3.5 MB，4–7 s；每景约 0.9 MB，单个连接只有约 30 KB/s，须拆成几段同时下载                        |
| 山峰坐标与海拔         | OpenFreeMap 矢量瓦片的 `mountain_peak` 图层                                      | 同上                                                                               | 每个机位 18 张，约 0.5–1 MB；海拔来自 OpenStreetMap                                                        |
| 水面的范围             | OpenFreeMap 矢量瓦片的 `water` 图层                                              | 同上                                                                               | 青岛两处分别为 45 与 49 张，其中一部分与山峰共用；连同潮汐约占 4 MB                                        |
| 林地                   | ESA WorldCover 2021（10 m），由微软 Planetary Computer 切成瓦片                  | **CC BY 4.0**，须署名                                                              | 与下两项合计每个机位 11–17 张、0.2–0.7 MB；2021 年以后的变化没有反映                                       |
| 树高                   | Copernicus DEM GLO-30（含树冠的表面高程），来源同上                              | 免费使用，须按原文署名                                                             | 与地面高程相减后标定，误差约 6 m                                                                           |
| 林型                   | MODIS 每年的地表分类 MCD12Q1（约 500 m），由 NASA GIBS 提供                      | 开放数据，须致谢                                                                   | 取 2023 年；瓦片只有颜色，按图例还原类别                                                                   |
| 道路、桥与河流的中线   | OpenFreeMap 矢量瓦片的 `transportation` 与 `waterway` 图层                       | 同上                                                                               | 每个机位约 30 张：山区 0.2 MB、县城约 1 MB、东京约 11 MB；没有宽度、车道数、桥高与路灯                     |
| 建筑                   | Overture Maps 的建筑图层，PMTiles 瓦片，存于 AWS                                 | **ODbL-1.0**，须署名 Overture 与 OpenStreetMap                                     | 每个机位 0.03–7.3 MB，2–7 s；每月更新，只保留最近两版；内地与小镇的高度多半缺失                            |
| 日本的城市模型         | 国土交通省 PLATEAU，3D Tiles 瓦片                                                | **公共データ利用規約 1.0**，与 CC BY 4.0 兼容；须注明出处，并说明经过加工          | 每个机位至多 40 MB，2–9 s；可跨域读取，不需要密钥；为试验性服务，不保证期限                                |
| 潮汐                   | Open-Meteo Marine 的 `sea_level_height_msl`（MeteoFrance SMOC，0.08°）           | 免费版仅限非商业；数据 CC BY 4.0，须按原文致谢哥白尼海洋服务；**注明不可用于航海** | 一年逐时约 143 KB；近岸的格子常无数据，改用附近的海面；西雅图一带没有                                      |
| 涌浪                   | Open-Meteo Marine 的涌浪波高、周期与方向（主要为 MeteoFrance MFWAM，0.08°）      | 同上                                                                               | 前 2 天至后约 9 天；河口之内没有；载入失败时海面只有当地的风浪                                             |

Sentinel-2 的影像目录由 Element 84 的 [Earth Search](https://github.com/Element84/earth-search) 提供，文件存放在 AWS 的[公开数据集](https://registry.opendata.aws/sentinel-2-l2a-cogs/)中，两者都不需要账号，但没有服务承诺。只读取所需范围与分辨率的部分，不下载整景。

Overture 的瓦片地址含有版本号，因此先查最新一版。这些瓦片由 Overture 作为[示例](https://docs.overturemaps.org/examples/overture-tiles/)提供，没有服务承诺；高度只在最细的 14 级才有。它汇集 OpenStreetMap、微软等多家的轮廓，署名方式见其[说明](https://docs.overturemaps.org/attribution/)。

PLATEAU 的使用条件见其[网站的条款](https://www.mlit.go.jp/plateau/site-policy/)：公共データ利用規約与 CC BY 4.0 兼容，也不妨碍按 ODC BY 或 ODbL 使用；模型的著作权归各地方公共团体，加工后不得让人以为是国土交通省制作的。瓦片取自「各市最高细节」的合并目录，网址随数据更新而变，因此每次先读最新的目录。

瓦片以 IRSA 为首选、CDS 为备用。CDS 的 `alaskybis` 镜像在开发机上连接超时，不采用。

## 构建期处理成静态文件

| 用途               | 来源                                                 | 许可证                                                         | 说明                                                                                                                                                                                                                                                                           |
| ------------------ | ---------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 亮星与星名         | HYG Database（已迁至 Codeberg）                      | CC BY-SA 4.0                                                   | 首屏星表                                                                                                                                                                                                                                                                       |
| 较暗恒星           | AT-HYG v4.0（第谷 2 与 HYG 的汇编）                  | CC BY-SA 4.0                                                   | 取 11 等以内的子集，源文件 70 MB，处理后 4.6 MB。Gaia DR3 的查询接口没有跨域头，仅用于标定                                                                                                                                                                                     |
| 过曝天体的影像     | SDSS DR9 g、r 波段，经 CDS hips2fits 截取            | SDSS 数据为公有领域；CDS 的 HiPS 为 ODbL-1.0                   | 11 个天体，处理后共 1.7 MB                                                                                                                                                                                                                                                     |
| 影像衔接用的贴图   | DSS2 color HiPS 的 3 级瓦片                          | 同 DSS，**CC BY-NC-SA 4.0**                                    | 处理后共 2.3 MB                                                                                                                                                                                                                                                                |
| 银河底图           | NASA SVS Deep Star Maps 2020                         | 需署名 NASA/GSFC SVS、Gaia                                     | 线性 HDR，且已剔除亮星，适合与星表叠加；采用 4K 版，处理后 2.1 MB；8K 版 137 MB，16K 版 434 MB                                                                                                                                                                                 |
| Hα 底图（北天）    | NSNS DR0.2（Ziegenbalg 2024），经 CDS 的 HiPS 取得   | **CC BY-NC-SA 4.0**                                            | FITS 瓦片，以瑞利为单位；下载 138 MB。与下一行合成一张，处理后 2 MB                                                                                                                                                                                                            |
| Hα 底图（南天）    | Finkbeiner 2003，经 CDS 的 HiPS 取得                 | HiPS 为 ODbL-1.0；须注明 Finkbeiner 2003 及 WHAM、VTSS、SHASSA | 约 6′ 分辨率，覆盖全天，只用于赤纬 −11° 以南                                                                                                                                                                                                                                   |
| 相机对 Hα 的响应   | Jiang 等 2013 的 28 台相机实测数据                   | 只用于计算常数，不随应用分发                                   | 见 `tools/calibrate-h-alpha.ts`；极光的颜色也由它求得，见 `tools/calibrate-aurora.ts`                                                                                                                                                                                          |
| 月面               | NASA SVS CGI Moon Kit（LRO）                         | 需署名 NASA/GSFC SVS                                           | 反照率与高程，处理后共 4.7 MB                                                                                                                                                                                                                                                  |
| 深空天体目录       | OpenNGC                                              | CC BY-SA 4.0                                                   | 尺寸、星等、类型、别名；中文名自行整理，并与 Wikidata 核对                                                                                                                                                                                                                     |
| 恒星中文名         | Stellarium 的中国星官数据                            | CC BY-SA 4.0                                                   | 按依巴谷编号对应，约 3000 颗                                                                                                                                                                                                                                                   |
| 恒星与深空的日文名 | 维基数据；深空天体另核对日文维基百科的条目名         | CC0                                                            | 约 430 颗恒星、60 多个深空天体；两处都没有通行名称的只标编号                                                                                                                                                                                                                   |
| 星座的日文名       | 国立天文台历计算室的一览                             | 事实数据，注明出处                                             | 88 个，已逐条核对                                                                                                                                                                                                                                                              |
| 星座连线           | Stellarium modern                                    | CC BY-SA 4.0                                                   | 88 个星座，17 kB；巨蛇座分为头尾两段。星座归属由 `astronomy-engine` 按 IAU 边界判断                                                                                                                                                                                            |
| 流星雨参数         | IMO 2027 Meteor Shower Calendar                      | 事实数据，注明出处；日历中没有写明转载限制                     | 含 ZHR、r、速度、辐射点漂移表；**每年更新一次**。只录入 9 个流星雨的参数，不转载原表                                                                                                                                                                                           |
| 远处的高楼         | OpenStreetMap，经弗赖堡大学的 QLever 查询            | ODbL-1.0，须署名 OpenStreetMap                                 | 全球 100 m 以上的约 3.6 万栋，处理后 3.8 MB；QLever 每分钟只给 30 秒查询时间，全部重新下载约 5 分钟                                                                                                                                                                            |
| 大桥的桥塔         | OpenStreetMap，经弗赖堡大学的 QLever 查询            | ODbL-1.0，须署名 OpenStreetMap                                 | 1391 座，其中 308 座有高度，处理后 39 KB；不少大桥没有标出桥塔                                                                                                                                                                                                                 |
| 地标的精细模型     | 在 Blender 中自制，其中 22 座来自 Tamatamatori       | CC BY 4.0，须署名 Tamatamatori                                 | 62 座，41.3 MB；流程与灯光的依据见[地标精模](landmarks.md)，各座的参考资料见 `landmarks/<id>.json`                                                                                                                                                                             |
| 地标的对照照片     | 维基共享资源，逐张注明作者                           | CC0、CC BY 或 CC BY-SA，逐张不同                               | 用来对齐模型，原图不入库；[列表](landmark-gallery.md)中的对比图含缩小的照片，作者与许可注明在每座下方                                                                                                                                                                          |
| 人像的基础人体     | MakeHuman 的基础网格与骨骼                           | CC0 1.0                                                        | 用来摆出幣舞桥铜像的姿态；原作另有著作权，见[地标精模](landmarks.md)                                                                                                                                                                                                           |
| 地标的点云与航拍   | 静冈县 VIRTUAL SHIZUOKA；新西兰 LINZ；东京都区部点云 | CC BY 4.0，须署名三者                                          | 用于千贯门、牛着岩、爪木埼灯台、Archway Islands、雷因格角、纳盖特角、卡斯尔角、帕利瑟角、埃格蒙特角、怀帕帕角、东角灯塔、分裂苹果岩、好牧羊人教堂、莫埃拉基圆石与瓦纳卡孤树，处理后 0.9 MB；新西兰的点云由 OpenTopography 分发；东京都的只用来量门大桥两岸的位置与标高，不入库 |
| 地标的位置与礁石   | 国土地理院的航空照片与 1 m、5 m 高程（航空激光）     | 国土地理院コンテンツ利用規約，须注明出处与加工                 | 影像只用来量取位置，不入库；1 m 高程加工成大洗、桥杭岩与秋谷的礁石；5 m 的用于岸上；矢量瓦片的铁路中心线用来核对第一只见川桥梁的走向                                                                                                                                           |
| 光污染             | New World Atlas 2015（Falchi 等，2016）              | **CC BY-NC 4.0**                                               | 下载 653 MB，解开为 2.9 GB 的 GeoTIFF，30″ 网格；处理后 3.8 MB。须同时引用数据集与论文                                                                                                                                                                                         |

## 建筑高度的候选数据

中国内地的建筑多半没有高度。两份候选都没有接入，理由见 [D89](https://github.com/Imanity/HoshizoraMieru/blob/main/docs/decisions.md)：

| 数据                                                                                        | 许可证                       | 大小               | 准确程度                               |
| ------------------------------------------------------------------------------------------- | ---------------------------- | ------------------ | -------------------------------------- |
| [GlobalBuildingAtlas](https://essd.copernicus.org/articles/17/6647/2025/)（慕尼黑工业大学） | 高度 CC BY-NC 4.0，轮廓 ODbL | 东亚约 89 GB       | 抽取四城与标注对照，见下               |
| [CNBH-10m](https://zenodo.org/record/7827315)                                               | CC BY 4.0                    | 10.9 GB，10 m 网格 | 论文自报均方根误差 6.1 m；没有自行核对 |

GlobalBuildingAtlas 与 OpenStreetMap 标注的 6247 栋对照：楼越高低估越多，10 m 以下的中位比值为 1.24，170 m 以上只有 0.29。误差的中位数（米）：

| 城市 | 现行的估计 | GlobalBuildingAtlas |
| ---- | ---------- | ------------------- |
| 上海 | 9.5        | 7.9                 |
| 广州 | 7.7        | 8.8                 |
| 香港 | 33.4       | 14.9                |
| 杭州 | 33.0       | 40.0                |

## 署名

来源、许可证、所做的改动与要求的致谢逐项登记在 `src/data/credits.ts`，**应用必须把它们显示出来**。Open-Meteo 要求在显示数据的地方附上链接，天气面板须另加一处。

已对照原文的有 [EOxCloudless](https://cloudless.eox.at/license-non-commercial)、[哥白尼 Sentinel](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice)、[DSS](https://archive.stsci.edu/dss/copyright.html)、[SDSS](https://www.sdss.org/collaboration/image-use-policy/)、[NSNS](https://www.simg.de/nebulae3/dr0_2)、[hips2fits](https://alasky.cds.unistra.fr/hips-image-services/hips2fits)、[Open-Meteo](https://open-meteo.com/en/licence)、[OpenFreeMap](https://openfreemap.org/quick_start/)、[Mapterhorn](https://mapterhorn.com/attribution) 与 [OpenStreetMap](https://www.openstreetmap.org/copyright)。Finkbeiner、MPC 与 GFZ 的页面在 2026-12-23 无法取得或没有正文，署名沿用此前核实的内容。

## 排除的来源

- **Mellinger 银河全景**：效果很好，但标注「All rights reserved」。改用 NASA Deep Star Maps。
- **NSNS 的 8 位彩色瓦片**：做过非线性的高通滤波并加回亮星，亮度不可信，只能使用 FITS 瓦片。
- **CDS 的 Gaia 星表分块服务**：开发机无法连接，不能作为运行时依赖。
- **Meta 与世界资源研究所的树高（1 m）**：不允许网页直接读取，须下载后自行切块托管。改由两种高程之差推算，误差约 6 m。
- **Global Forest Watch 的树高档次**：可以直接读取，误差 7.2 m，不如上面的推算。
- **ESA CCI 的土地覆盖**：林型分得更细（300 m），但许可证限教育与科研。
- **EOT20 潮汐模型**：[全球分潮常数](https://www.seanoe.org/data/00683/79489/)，CC BY 4.0，精度好，但须下载约 2 GB 再自行切块托管。改由海洋模式的海面高度就地分析，开阔海岸的误差只有几厘米。

## 依赖库

`astronomy-engine`（MIT，太阳、月球、行星位置与升落事件）、`three`（MIT）、`@photostructure/tz-lookup`（CC0，由坐标查时区）、`@mapbox/vector-tile` 与 `pbf`（BSD-3-Clause，解码山峰与水面）、`pmtiles`（BSD-3-Clause，按范围读取建筑瓦片，自行解析目录与压缩并不划算）、`satellite.js`（MIT，由轨道根数推算空间站的位置；自行实现 SGP4 容易出错。它的总入口还导出批量计算用的 wasm，由[构建插件](../src/vite-plugin.ts)换成空模块）、`earcut`（ISC，把带天井的屋顶切成三角形）。城市模型用 three 附带的 Draco 解码器（Apache-2.0）解开，没有新增依赖。Aladin Lite 是 LGPL，只参考其思路，不复制代码。

## 风险

| 风险                             | 影响                       | 应对                                                         |
| -------------------------------- | -------------------------- | ------------------------------------------------------------ |
| DSS 底片拼板色差、亮星云核心过曝 | 深空画面出现色块或缺少细节 | M3 已扣除底色，并为 11 个天体换用 SDSS；其余明亮星云仍会过曝 |
| 巡天瓦片服务慢或不可用           | 长焦画面模糊               | 双镜像切换、逐级模糊到清晰、浏览器缓存                       |
| 光污染图集过时                   | 城市周边亮度偏差           | 允许输入 Bortle 等级或实测 SQM 覆盖                          |
| 集成显卡或手机性能不足           | 掉帧                       | 运动时自动降低分辨率；大气每帧只算两张小查找表               |
| 高程数据削平尖峰                 | 幺妹峰仰角曾偏低 0.84°     | 已用山峰海拔修正，见 [rendering.md](rendering.md#地形)       |
| 卫星影像误判或长期多云           | 积雪位置有误               | 看不清处用雪线推算并注明；写出影像日期；可以关闭             |
| 影像目录或存档停用               | 地面不画雪                 | 界面说明；离线保存时跳过积雪，其余照常                       |
| 地表影像服务停用                 | 地面退回素色               | 离线保存时跳过并注明；山形、光影与积雪不受影响               |
| 当季的影像多云或停用             | 地表颜色退回 2020 年合成的 | 界面注明取自哪天；薄云的分量压低；失败时照旧显示             |
| 空间站根数停用或过期             | 不显示空间站               | 用上次下载的内容，离历元超过三天即不再显示                   |
| 地磁活动的预报停用或改版         | 不画极光                   | 界面说明；仍可手动指定 Kp                                    |
| 建筑瓦片停用或改版               | 画面中没有建筑             | 界面说明；离线保存时跳过建筑，其余照常                       |
| 林地的瓦片服务停用               | 画面中没有树               | 界面说明视野可能更窄；其余照常                               |
| 城市模型的服务停用或改版         | 日本的建筑外观退回示意     | 保留按地图画出的建筑；读不懂的瓦片跳过，其余照用             |

## 主要出处

- [CelesTrak 的根数](https://celestrak.org/NORAD/elements/)、[标准星等的定义](https://satobs.org/seesat/Apr-2001/0295.html)、[天宫的亮度](https://space.com/stargazing/a-bright-space-station-will-soar-over-the-us-this-week-and-its-not-the-iss-heres-how-to-see-it)、[星座的日文名](https://eco.mtk.nao.ac.jp/koyomi/faq/constellations.html)
- [DSS 数据使用条款（MAST）](https://archive.stsci.edu/dss/copyright.html)、[DSS2 color HiPS 元数据](https://alasky.cds.unistra.fr/DSS/DSSColor/properties)
- [Open-Meteo 条款](https://open-meteo.com/en/terms)、[定价与限额](https://open-meteo.com/en/pricing)
- 光污染图集：Falchi 等 2016 的[数据集](https://doi.org/10.5880/GFZ.1.4.2016.001)与[论文](https://doi.org/10.1126/sciadv.1600377)。压缩包内的说明仍写有 2016 年的使用限制，数据页已于 2019-11-13 改为 CC BY-NC 4.0，以后者为准
- [Kyba 等 2011，云对夜空亮度的放大](https://doi.org/10.1371/journal.pone.0017307)
- [NASA Deep Star Maps 2020](https://science.nasa.gov/svs/deep-star-maps-2020)
- [IMO 2027 流星雨日历](https://www.imo.net/files/meteor-shower/cal2027.pdf)、[MPC 彗星根数](https://www.minorplanetcenter.net/iau/MPCORB/CometEls.txt)
- 流星率的升降：Jenniskens 1994，数值见 [ECSS-E-ST-10-04C 表 C-2](https://spenvis.oma.be/ecss/e_st_10_04c/ecss_14_02_02.htm)；[肉眼感知概率](https://search.r-project.org/CRAN/refmans/vismeteor/html/vmperception.html)；[流量密度公式的转引](https://arxiv.org/pdf/2411.00183)；[流星起止高度，Koseki 2025](https://www.emeteornews.net/?p=22013)；[英仙座流星的绿色谱线](https://next.sciencegate.app/document/10.1139/p71-162)
- 标定相机极限的实拍记录：[Alan Dyer，The Amazing Sky](https://amazingsky.net/tag/shooting-stars/)
- [OpenNGC](https://github.com/mattiaverga/OpenNGC)、[HYG Database](https://codeberg.org/astronexus/hyg)、[AT-HYG](https://codeberg.org/astronexus/athyg)、[Stellarium 中国星官](https://github.com/Stellarium/stellarium/tree/master/skycultures/chinese)、[astronomy-engine](https://github.com/cosinekitty/astronomy)
- [Mapterhorn 数据来源](https://mapterhorn.com/attribution)、[OpenFreeMap](https://openfreemap.org)
- [NASA CGI Moon Kit](https://science.nasa.gov/svs/cgi-moon-kit)、[Noll 等 2012 夜天光模型](https://arxiv.org/abs/1205.2003)、[Crumey 2014 可见阈值](https://arxiv.org/abs/1405.4209)、[Thejll 等 2014 地照颜色](https://arxiv.org/abs/1401.1994)
- [Patat 等 2006 晨昏亮度](https://arxiv.org/abs/astro-ph/0604128)、[Mallama 等 2017 行星星等与颜色](https://arxiv.org/pdf/1609.05048)
- [SDSS 影像使用条款](https://www.sdss.org/collaboration/image-use-policy/)、[《依巴谷与第谷星表》第 2.2 节（第谷星等换算）](https://www.cosmos.esa.int/documents/532822/553204/sect2_02.pdf/9f2b5393-bc66-4480-89d2-88200aecf5c8)
- [EOxCloudless 非商业许可](https://cloudless.eox.at/license-non-commercial)；天空光比例：Dozier 与 Frew 1990（[doi:10.1109/36.58986](https://doi.org/10.1109/36.58986)），式 7b 对照了 [TopoCalc 的实现](https://github.com/USDA-ARS-NWRC/topocalc)
- [Open-Meteo Marine](https://open-meteo.com/en/docs/marine-weather-api)、[CNES 的交点因子](https://cnes.github.io/aviso-fes/theory/nodal_corrections.html)；波浪与水面反射的出处见 [rendering.md](rendering.md#水面开关)
- [哥白尼 Sentinel 数据的法律声明](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice)、[UTM 投影的级数（Karney 2011）](https://arxiv.org/abs/1002.1417)
- 白沫与涌浪：[Monahan 与 O'Muircheartaigh 1980](https://journals.ametsoc.org/view/journals/phoc/10/12/1520-0485_1980_010_2094_opldoo_2_0_co_2.xml)、[Trees 与 Stam 2019](https://arxiv.org/abs/1904.08922)、[Callaghan 等 2012](https://data-ww3.ifremer.fr/BIB/Callaghan_etal_JGR2012.pdf)；沙尘：[AERONET](https://aeronet.gsfc.nasa.gov/) 的 1.5 级数据，只用于标定，不随库分发；太阳活动：[SWPC 的太阳周期](https://www.swpc.noaa.gov/products/solar-cycle-progression)
- 树林：[ESA WorldCover](https://esa-worldcover.org/)、[MCD12Q1](https://doi.org/10.5067/MODIS/MCD12Q1.061)；落叶的时节：[哈佛森林 HF003](https://harvardforest1.fas.harvard.edu/exist/apps/datasets/showData.html?id=HF003)（[O'Keefe 与 VanScoy 2024](https://doi.org/10.6073/pasta/bc5d2c15df4fa81aeadcd59ed7580c91)）、[Richardson 等 2019](https://doi.org/10.1002/aps3.1228)
- 极光：[SWPC 的 Kp 预报](https://www.swpc.noaa.gov/products/planetary-k-index)、[地磁暴分级](https://www.swpc.noaa.gov/noaa-scales-explanation)、[Dempsey 等 2005 谱带强度](https://doi.org/10.1071/AS04036)；极光带的边界见 [Carbary 2005](https://doi.org/10.1029/2005SW000162)，系数由 carbary-auroral-model（MIT）转录
- [three.js WebGPURenderer 说明](https://threejs.org/manual/pages/webgpurenderer.html)
