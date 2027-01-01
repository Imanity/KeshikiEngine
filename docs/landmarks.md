# 地标精模

60 座地标的精细模型随库发布：形体、材质颜色、夜间灯光、载入与制作流程都在这里，应用不必自带任何内容。怎样画见[渲染设计](rendering.md#地标的精细模型)。

模型在 Blender 中按公开的结构尺寸、实测的点云与实拍照片制作，除人像借用 MakeHuman 的 CC0 基础人体以外，没有使用第三方的网格与贴图，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 提供。前 22 座来自 Tamatamatori；其余在本仓库制作。每座的参考资料在 `landmarks/<id>.json` 的 `references` 中。

**幣舞桥的四尊铜像另有原作者。**「道东的四季」由舟越保武（春）、佐藤忠良（夏）、柳原義達（秋）、本郷新（冬）创作，作品仍在著作权保护期内。它们是常设在户外的公共雕刻，日本[著作権法](https://laws.e-gov.go.jp/law/345AC0000000048)第 46 条允许在画面中利用，但不包括复制成雕刻。因此上面的 CC BY 只涉及我们的建模，不可用这个模型打印或铸造雕像；其他国家的规定可能不同。

**已完成的每一座**，连同照片与渲染的对比图和 Tamatamatori 分享链接，见[列表](landmark-gallery.md)。还没做的候选见待办：[日本](todo/landmarks-japan.md)、[新西兰](todo/landmarks-new-zealand.md)。

**新增或修正一座**，对 agent 说一句「给某某建模」即可：完整的步骤、对齐照片的工具与验收标准在[地标建模技能](../.agents/skills/landmark-modeling/SKILL.md)，Claude Code 与 Codex 都会自动读到。

## 文件

| 位置                                | 内容                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `landmarks/<id>.py`、`*_profile.py` | 建模脚本与截面尺寸，由 `export.py` 在 Blender 中运行                                   |
| `landmarks/<id>.json`               | 登记：坐标、朝向、玻璃、灯光与参考资料                                                 |
| `landmarks/pagoda.py`               | 方形木塔共用：翘角的屋檐、椽、斗栱、勾栏与相轮                                         |
| `landmarks/bridge.py`               | 桥共用：沿中线排布的截面与带子、杆件、桥墩、成排的灯柱                                 |
| `landmarks/figure.py`、`clay.py`    | 人像共用：按关节的位置摆出姿态，再连同衣衫融成一尊塑像                                 |
| `landmarks/figures/body.npz`        | MakeHuman 的 CC0 基础人体，精简后的网格、骨骼与权重                                    |
| `landmarks/rock.py`                 | 礁石与崖壁共用：由高度场开洞、加岩面的起伏、按材质分构件                               |
| `landmarks/tree.py`                 | 名木共用：由粗到细的枝条、板根与羽状的小枝                                             |
| `landmarks/masonry.py`              | 石墙共用：在墙面上开洞、砌满大小不一的毛石、窗洞的侧壁                                 |
| `landmarks/measured/<id>.npz`       | 礁石的高度与俯视的颜色，或名木的枝条与小枝，从实测或照片得出                           |
| `landmarks/photos/<id>.json`        | 对照照片的出处、相机、轮廓与偏差；照片原图不入库                                       |
| `landmarks/gallery.json`            | [列表](landmark-gallery.md)的次序、所在地与代表照片；对比图在 `docs/landmark-gallery/` |
| `public/data/landmarks/<id>.bin`    | 成品的形体，合计 39.3 MB；应用只载入 50 km 以内的，逐座下载                            |
| `src/core/buildings/landmarks.json` | 目录：坐标、高度，以及各构件的颜色与灯光，由登记生成                                   |

形体沿用 Tamatamatori 的 TTLM 1 格式，迁入时逐字节未变。那里的[实拍复核](https://github.com/Imanity/Tamatamatori/blob/main/docs/architecture/landmark-pipeline.md)以文件的哈希登记，因此仍然有效。颜色与灯光不写进形体，而是按构件记在目录里：改一盏灯不必重新下载模型，也不必重新复核。

## 制作

需要 Blender 5.3.1，在仓库根目录运行，可一次给出几座的名称：

```sh
node .agents/skills/landmark-modeling/scripts/build.mjs tokyo-tower
```

它先在 Blender 中运行 `landmarks/export.py`，把工程与 GLB 写到 `.cache/landmarks/`，再由 `tools/build-landmarks.ts` 更新这几座的形体与目录。同样的输入得到逐字节相同的形体。全部重新生成用 `pnpm data:landmarks`，须缓存中各座的 GLB 都在；只改登记中的灯光、坐标或占地时，以 `node tools/build-landmarks.ts <id>` 运行后一步即可，同样需要这一座的 GLB。

改了形体以后重新与照片比对：前 22 座回到 Tamatamatori 运行该座的 `scripts/check-*.py`，其余的用技能中的 `align.py fit`。前 22 座在 `landmarks/photos/` 中只登记了列表用到的照片，相机由那里的复核结果换算而来。四面对称的塔单凭轮廓分不出朝向，这几张另以照片的卫星定位或背景中的楼核对过；远处拍的几张单凭轮廓也定不出远近，机位依背景与岸线推定，以 `positionNote` 注明。

## 登记

| 项                      | 含义                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `latitude`、`longitude` | 度，WGS-84                                                                                                                                                                |
| `heightM`               | 地面到最高处，米；模型按它缩放                                                                                                                                            |
| `foundationM`           | 模型伸到地面以下的部分，米，用来接上起伏的地形                                                                                                                            |
| `center`、`yawDegrees`  | 模型中正对坐标的一点，以及转到真北的角度                                                                                                                                  |
| `omit`                  | 不画的构件。太细的窗梃、遮阳带远看会闪烁，也占去大半三角形                                                                                                                |
| `glass`                 | 整片的玻璃：映出天空，夜里亮着窗灯                                                                                                                                        |
| `lamps`                 | 夜间的灯光：`on` 照亮哪些构件，`lux` 竖直面上的照度，`kelvin` 或线性的 `rgb` 为颜色，`aboveM` 只照这么高以上，`allNight` 彻夜亮着，用于灯塔                               |
| `sea`                   | 立在海中的礁石与鸟居：地形、岸线与林地中的同一座都由模型代替，水面随潮汐在其上涨落                                                                                        |
| `hill`                  | 陆上的山头：原点在海平面，模型的高度就是海拔；人可以站上去，下面的地形由 `shore` 压低。帕利瑟角灯塔的崖顶与长阶梯这样画                                                   |
| `clearM`                | 占地以外这么远以内不长树，米；林地图误把灌丛当作树林时登记                                                                                                                |
| `clearings`             | 四周没有树的几块空地，凸，逆时针，由航空照片圈出：林地图 10 m 一格，会把树林抹到岸边，挡住拍摄的机位                                                                      |
| `demolished`            | 地图上还画着、其实已经拆掉的房子，各取其中一点 `[东, 北]`，米；须有新近的航空影像或照片为证                                                                               |
| `groundM`               | 实测的地面海拔，米；高程抹平了所在的小丘、或湖面上有假的凹陷时登记，地形会抬到这么高，再以缓坡落回                                                                        |
| `onModel`               | 脚下的地由另一座地标的模型画出，地形不为它抬高；`groundM` 仍为塔脚的海拔。纳盖特角灯塔立在群礁模型的山头上                                                                |
| `shore`                 | 岸上实测的海拔，由技能中的 `shore.py` 写入；离岸几十米的礁石、四周陡落的窄台地才登记。眼前 100 m 以内只有这一块照实画出高低，别处是平坡；不在海里的，塔脚也立在这个海拔上 |
| `deck`                  | 桥才登记：`line` 桥面中线，坐标与模型相同；`besideM` 两侧这么远以内是它的占地，地图上的桥由模型代替，建筑与树木也只在这里面让开；`lamps` 成对的路灯，不等距的用 `atM`     |
| `leaves`                | 名木才登记：哪些构件是枝叶。每片四个顶点，由枝条一侧起绕行一周；登记后整棵改由[树的画法](rendering.md#名木)绘制，树高只量到枝梢                                           |
| `ashore`                | 模型中长在岸上的构件或材质，例如礁石旁的小丘与松树：不算作占地，免得它们与礁石之间的沙滩也削成海；塔旁的小屋与扶手也列入，地形才不会为它们抬高                            |

`omit`、`glass` 与 `on` 可以写构件或材质的名称；写错名称时生成会失败。登记了 `sea` 以后几项之一的，目录中另有俯视的凸包作为占地。

## 夜间灯光

**都是示意**，应用须在界面上注明。没有逐日的灯光表，也不表现节日配色、图案与闪烁；灯塔实际每隔几秒闪一次，日御碕还红白交替，这里画作常亮。

- **时间：** 日落点亮，午夜熄灭；灯塔的灯亮到日出。[东京塔](https://www.tokyotower.co.jp/lightup/)与[晴空塔](https://www.tokyo-skytree.jp/enjoy/lighting/)公布的都到 24 点；[帝国大厦](https://www.esbnyc.com/about/tower-lights)到凌晨两点，未逐座区分。
- **颜色：** 东京塔取冬季的暖橙色，晴空塔取「粋」的淡蓝，其余按通常的白光或暖光估计。埃菲尔铁塔与 CN 塔没有查到可引用的数值。
- **亮度：** 参照 CIE 150 对市中心（E4 区）外墙平均亮度的上限 25 cd/m²，[见此](https://www2.panasonic.biz/jp/lighting/plam/manual/plan/building/)；反照率 0.8 的白墙约需 100 lx。各座在 30–300 lx 之间，大本钟的钟面为 400 lx，各座灯台的透镜为 1000 lx，灯室的内壁 300 lx，没有公布的数值，只求夜里远远看得见。世贸三号楼只有窗灯，礁石没有灯光。严岛大鸟居约 2 cd/m²，由三张夜景照片的曝光参数反推；[每天点到 23 点](https://miyajima.or.jp/english/spot/spot_lightup.html)。忠灵塔 20 lx，由一张夜景照片中墙面与天空的明暗估计；[每天点到 22 点](https://www.tour.ne.jp/j_spot/1319402/)。八坂之塔同为 20 lx，颜色取照片中的暖黄光；[入夜点灯](https://aumo.jp/articles/60013)，没有查到熄灯的时刻。青岸渡寺三重塔没有查到夜间照明，不加灯光。白须神社的鸟居没有查到公布的点灯安排，不加灯光。东京门大桥由一张夜景照片估计，主桁的腹杆 100 lx，沿桥的线状灯 120 lx；[每天点到 24 点](https://www.gltjp.com/ja/directory/item/13950/)，线状灯实际每月换色，一律画作白色。第一只见川桥梁没有查到夜间照明，不加灯光。幣舞桥的灯笼 900 lx；夜景照片里铜像与像座只有路灯的余光，分别取 10 与 2.5 lx。[实际点到 22 点](https://www.minnacamera.com/spots/49)，周末与节前到 24 点；桥身与桥墩[每月换色](https://ja.kushiro-lakeakan.com/news/21450/)的彩灯没有画。
- **双子塔：** 夜里的银白色来自不锈钢的遮阳带，而它们因太细没有画出，反射的灯光便折算到玻璃上，灯光的 `rgb` 因此偏红，抵消玻璃的青色。
- **摩天轮与电视塔：** [Cosmo Clock 21](https://sp.jorudan.co.jp/illumi/spot_118570.html) 与[名古屋电视塔](https://www.nagoya-tv-tower.co.jp/)每晚换色，还有灯光秀与滚动的文字。前者取平时的绿色，冬季实际为红色；后者取一张夜景照片中的紫色，塔心的灯幕亮，钢架暗。摩天轮的大钟总是显示 21:00。
- **严岛大鸟居：** 照片中丹涂在灯下是金黄色，而三原色相乘只能得到深红，所以按照片中的颜色反求 `rgb`，丹涂与木口各用一组。

灯光只照亮模型自己，不照亮地面、邻楼与夜空，也没有光束。

## 测试

`landmark-gallery.test.ts` 核对列表与目录一致，每座都有对比图、照片的许可与分享链接。

`src/core/buildings/landmark-models.test.ts` 核对每一座的三角形、法线与朝向、高度、几处外形特征，以及地图上四周的建筑哪些该换掉、哪些该留下。
