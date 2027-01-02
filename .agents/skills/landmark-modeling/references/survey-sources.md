# 实测数据源

优先用航空激光点云，其次是高分辨率的高程与正射影像。只下载所需的图幅；单个文件超过约 100 MB 时先征得用户同意。用过的来源必须写进登记的 `references`。

## 用过的

| 地区       | 内容                                     | 许可              | 取得的方法                                                                                                                                  |
| ---------- | ---------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 日本静冈县 | 点云、正射影像 0.2 m（VIRTUAL SHIZUOKA） | CC BY 4.0         | [AWS 开放数据](https://registry.opendata.aws/virtual_shizuoka/)，桶 `virtual-shizuoka`，EPSG:6676，见下                                     |
| 新西兰     | 航拍 0.2 m 起，1 m 高程与地表高          | CC BY 4.0（LINZ） | 桶 `nz-imagery`、`nz-elevation`（ap-southeast-2），EPSG:2193；COG 格式，`survey.py` 与 `shore.py --height` 可直接读网址，只取所需部分；见下 |
| 新西兰     | 航空激光点云                             | CC BY 4.0（LINZ） | 由 OpenTopography 分发，桶 `opentopography`，免登录；一幅 20–60 MB，见下                                                                    |
| 日本全国   | 1 m 高程、航空照片（国土地理院瓦片）     | 注明出处与加工    | `survey.py --gsi`，见下                                                                                                                     |
| 东京都区部 | 点云（2024 年测，海面上的桥已剔除）      | CC BY 4.0         | [G 空间信息中心](https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024)，EPSG:6677，按图幅下载；不少超过 100 MB，先看大小                |
| 日本全国   | 铁路与道路的中心线（国土地理院矢量瓦片） | 注明出处与加工    | `optimal_bvmap-v1`，16 级；用来核对桥的走向与影像是否一致                                                                                   |
| 日本全国   | 5 m 高程（同上）                         | 同上              | `shore.py`，只用来量岸上的海拔；大多数地方都有                                                                                              |

**国土地理院的 1 m 高程。** 由航空激光测得，不含建筑与树冠，水面没有数据，不是处处都有。尖细的岩柱会被削低几米（桥杭岩最高的一根 13.6 m，照片中是 18 m），贴着水面的石缘也常缺。许可见[地理院タイル一覧](https://maps.gsi.go.jp/development/ichiran.html)，出处与加工都要注明。

**新西兰的图幅。** 1 m 高程在 `new-zealand/new-zealand/{dem_1m,dsm_1m}/2193/<图幅>.tiff`，前者去掉了建筑与植被；图幅是 LINZ 1:50000 地形图的编号，例如雷因格角 `AT24`、纳盖特角 `CG15`、卡斯尔角 `BP36`、帕利瑟角 `BR33`、埃格蒙特角 `BJ28`、怀帕帕角 `CH12`、东角 `BD45`、分裂苹果岩 `BP25`、特卡波湖 `BY17`、莫埃拉基 `CC18`、瓦纳卡 `CB12`。影像在 `<地区>/<地区>_<年>_<分辨率>/rgb/2193/<图幅>_5000_<行列>.tiff`。点云在 `https://opentopography.s3.sdsc.edu/pc-bulk/<数据集>/CL2_<图幅>_<年>_1000_<行列>.laz`，例如 `NZ21_OtagoCC`、`NZ21_Taranaki`、`NZ21_South`、`NZ23_Gisborne/Addendum1`、`NZ23_AbelTas_GB`、`NZ15_Mack_Cant`、`NZ22_Wanaka`；惠灵顿大区没有找到点云，两处都用 1 m 地表高；没有颜色，飞鸟与反光的点标作噪点，`survey.py` 已剔除。离岸稍远的礁石常在点云以外。影像里的高处会往外倒：纳盖特角 82 m 高的塔顶偏出 4 m。高程的零点是 NZVD2016，做海边的地标要换到平均海面：各地旧基准与它的差见 [LINZ](https://www.linz.govt.nz/guidance/geodetic-system/coordinate-systems-used-new-zealand/vertical-datums/local-mean-sea-level-datums)，但尼丁加 0.2 m。

**静冈的图幅。** 文件形如 `2020/LP/Ground/08/OE/75/08OE7535.zip`：`08` 为平面直角坐标系第 VIII 系。第一个字母为行，由北纬方向 +300 km 起向南每 30 km 一行（A–T）；第二个字母为列，由 −160 km 起向东每 40 km 一列（A–H）。其后两位把一幅分为 10×10（先行后列），再后两位又分为 10×10，每幅宽 400 m、高 300 m。`LP/Ground` 是地面点，不含植被，但礁石与建筑仍在其中。

## 没有用过的

美国 3DEP、英国环境署、荷兰 AHN、瑞士 swisstopo、法国 IGN、日本 PLATEAU 都公开点云或高程。用之前核对当前的许可与下载方法，用过后移到上表。

## 没有实测时

- 高程 30 m 级的全球数据只能用来核对海拔的量级：它会把几十米见方的小丘与礁石抹平。
- 改用照片与航拍推算，见 [photo-alignment.md](photo-alignment.md#没有实测高程时)。
