# 地标精模

22 座地标的精细模型随库发布：形体、材质颜色、夜间灯光、载入与制作流程都在这里，应用不必自带任何内容。怎样画见[渲染设计](rendering.md#地标的精细模型)。

模型由 Tamatamatori 在 Blender 中按公开的结构尺寸与实拍照片制作，没有使用第三方的网格与贴图，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 提供。每座的参考资料在 `landmarks/<id>.json` 的 `references` 中。

## 文件

| 位置                                | 内容                                                       |
| ----------------------------------- | ---------------------------------------------------------- |
| `landmarks/<id>.py`、`*_profile.py` | 建模脚本与截面尺寸，由 `export.py` 在 Blender 中运行       |
| `landmarks/<id>.json`               | 登记：坐标、朝向、玻璃、灯光与参考资料                     |
| `public/data/landmarks/<id>.bin`    | 成品的形体，合计 9.2 MB；应用只载入 50 km 以内的，逐座下载 |
| `src/core/buildings/landmarks.json` | 目录：坐标、高度，以及各构件的颜色与灯光，由登记生成       |

形体沿用 Tamatamatori 的 TTLM 1 格式，迁入时逐字节未变。那里的[实拍复核](https://github.com/Imanity/Tamatamatori/blob/main/docs/architecture/landmark-pipeline.md)以文件的哈希登记，因此仍然有效。颜色与灯光不写进形体，而是按构件记在目录里：改一盏灯不必重新下载模型，也不必重新复核。

## 制作

需要 Blender 5.3.1，在仓库根目录运行：

```sh
blender --background --factory-startup --python-exit-code 1 --python landmarks/export.py -- tokyo-tower
pnpm data:landmarks
pnpm format
```

第一步把工程与 GLB 写到 `.cache/landmarks/`，可一次给出几座的名称；第二步由全部 GLB 重新生成形体与目录。同样的输入得到逐字节相同的形体。只改灯光或颜色时，第一步不能省略，除非缓存中的 GLB 还在。

改了形体以后，须回到 Tamatamatori 运行该座的 `scripts/check-*.py`，与实拍照片重新比对。

## 登记

| 项                      | 含义                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| `latitude`、`longitude` | 度，WGS-84                                                                                                   |
| `heightM`               | 地面到最高处，米；模型按它缩放                                                                               |
| `foundationM`           | 模型伸到地面以下的部分，米，用来接上起伏的地形                                                               |
| `center`、`yawDegrees`  | 模型中正对坐标的一点，以及转到真北的角度                                                                     |
| `omit`                  | 不画的构件。太细的窗梃、遮阳带远看会闪烁，也占去大半三角形                                                   |
| `glass`                 | 整片的玻璃：映出天空，夜里亮着窗灯                                                                           |
| `lamps`                 | 夜间的灯光：`on` 照亮哪些构件，`lux` 竖直面上的照度，`kelvin` 或线性的 `rgb` 为颜色，`aboveM` 只照这么高以上 |

`omit`、`glass` 与 `on` 可以写构件或材质的名称；写错名称时生成会失败。

## 夜间灯光

**都是示意**，应用须在界面上注明。没有逐日的灯光表，也不表现节日配色、图案与闪烁。

- **时间：** 日落点亮，午夜熄灭。[东京塔](https://www.tokyotower.co.jp/lightup/)与[晴空塔](https://www.tokyo-skytree.jp/enjoy/lighting/)公布的都到 24 点；[帝国大厦](https://www.esbnyc.com/about/tower-lights)到凌晨两点，未逐座区分。
- **颜色：** 东京塔取冬季的暖橙色，晴空塔取「粋」的淡蓝，其余按通常的白光或暖光估计。埃菲尔铁塔与 CN 塔没有查到可引用的数值。
- **亮度：** 参照 CIE 150 对市中心（E4 区）外墙平均亮度的上限 25 cd/m²，[见此](https://www2.panasonic.biz/jp/lighting/plam/manual/plan/building/)；反照率 0.8 的白墙约需 100 lx。各座在 30–300 lx 之间，大本钟的钟面为 400 lx。世贸三号楼只有窗灯。
- **双子塔：** 夜里的银白色来自不锈钢的遮阳带，而它们因太细没有画出，反射的灯光便折算到玻璃上，灯光的 `rgb` 因此偏红，抵消玻璃的青色。

灯光只照亮模型自己，不照亮地面、邻楼与夜空，也没有光束。

## 测试

`src/core/buildings/landmark-models.test.ts` 核对每一座的三角形、法线、高度、几处外形特征，以及地图上四周的建筑哪些该换掉、哪些该留下。
