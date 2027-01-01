# 待办：新西兰地标精模

整理于 2027-01-02，依据 v0.27.0（`e09211a`）。已建成的见[列表](../landmark-gallery.md)，不再写在这里；做完一处就从这里删掉。原清单第一梯队的 18 处已建成 10 处：七座灯塔、分裂苹果岩、好牧羊人教堂与莫埃拉基圆石。

入选标准、「截图」「高程」等说法与照片许可，同[日本的待办](landmarks-japan.md)；「实测」是官方的 1 米地表高。实测高程与点云的取法见[测量数据](../../.agents/skills/landmark-modeling/references/survey-sources.md)。树以外的现状核于 v0.25.0，此后没有逐处重看。

## 树

画法用现成的[名木](../rendering.md#名木)，做法见[建模技能](../../.agents/skills/landmark-modeling/SKILL.md)：一张落叶期的照片描枝条，另一个方向的照片定前后。

### 先做：瓦纳卡孤树 That Wānaka Tree

奥塔哥，-44.6984, 169.1176

- **值得拍的：** 长在湖水里的一棵柳树，背后是雪山。四季、晨雾、长曝光都有人拍。
- **现状（截图，画了树）：** 湖里没有这棵树。旁边的湖岸反而画满了通用针叶树，会挡住机位。
- **建模要点：** 树干的斜度与分叉就是它的辨识度，枝干要按照片建。叶子分夏绿、秋黄、冬枯三种。[2020 年被锯掉过几根大枝](https://www.cnn.com/travel/article/wanaka-tree-new-zealand-vandalism-intl-hnk/index.html)，要用之后的照片。湖岸的树用现有的 `clearings` 清掉。
- **照片：** [晨雾极简](https://www.flickr.com/photos/melvin_nicholson/46522307382/) · [秋色长曝光](https://www.flickr.com/photos/dswindler/29860798912/) · [霞光](https://www.flickr.com/photos/sandeepachetan/34372509004/) · [夏](https://www.flickr.com/photos/chamacarol/50545319147/) · [日出，CC](https://commons.wikimedia.org/wiki/File:ThatWanakaTree_at_Sunrise.jpg) · [断枝后的 2020 年 10 月，CC](https://commons.wikimedia.org/wiki/File:Lake_Wanaka_Tree.jpg)

### 其他

| 树                                                            | 值得拍的                                                                                                                                                                     | 现状与要点                                                                                                                                          | 照片                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 会走路的树 Walking Tree<br>西海岸卡拉梅阿，-41.2485, 172.1304 | 牧场上一棵孤立的北方铁心木，两条「腿」像在迈步。[2024 年度之树](https://www.rnz.co.nz/news/top/518694/northern-rata-walks-away-with-victory-in-tree-of-the-year-competition) | 截图：空的牧场。[登记高 25 米](https://register.notabletrees.org.nz/tree/view/1970)，也有报道写 32 米。常绿。分腿的树干是辨识度所在，现有的板根要改 | [全貌，CC](https://commons.wikimedia.org/wiki/File:Karamea_Walking_Tree.jpg) · [阴云下](https://nzherald.co.nz/travel/west-coasts-walking-tree-in-the-running-for-nz-tree-of-the-year-2024/55CWIFTB45BVJJTOXQDNYZKD5I)                                                                                                                   |
| 斜坡角风吹树 Slope Point<br>南地，约 -46.667, 169.003         | 被南风吹成一边倒的树林                                                                                                                                                       | 截图：普通的小树丛。宜做成一种树形，不宜逐棵建                                                                                                      | [树列 1](https://www.flickr.com/photos/anitagould/378786936/) · [树列 2](https://www.flickr.com/photos/mhx/24830241312/) · [CC](https://commons.wikimedia.org/wiki/File:Slope_point_is_the_most_Southerly_point_of_the_South_Island._The_ever_present_force_of_the_Southerly_winds_carves_the_trees_into_surreal_forms._-_panoramio.jpg) |

格林诺奇湖边的柳树与码头同框，见下文[栈桥与水边](#栈桥与水边)，宜一起做。

### 季节与常绿怎么做

同样[只在名木里做](landmarks-japan.md#花期与常绿怎么做)，四周的树林不改：

- **南半球：** `leavesAt` 只按北半球推算，瓦纳卡的柳树季节会反过来，要把日期错开半年。这是做它的前提。
- **常绿：** 铁心木要登记为常绿，否则会落叶。

### 树的暂缓与不做

- **布伦纳湖孤树**（西海岸）：[水中一棵细高的树，雾景](https://www.flickr.com/photos/cannondigital/3895553761/)，画面很好。但照片是 2009 年的，具体位置和是否还在都没有查到。
- **雷因格角的 Te Aroha**（-34.4215, 172.6798）：海角尽头岩石上的 pōhutukawa，毛利传说中灵魂启程之处。[高约 7 米](https://register.notabletrees.org.nz/tree/view/1295)，从常用机位看只是岩石上一小点。它是圣地，做之前要考虑文化上的顾虑。
- **母鸡树 Chook Tree**（奥塔哥，-45.2690, 170.8003）与**水桶树 Bucket Tree**（惠灵顿塔瓦，-41.1847, 174.8274）：修剪成形的柏树，[前者](https://register.notabletrees.org.nz/tree/view/578)是 2025 年度之树，[后者](https://www.poriruanews.co.nz/?p=20116)入围 2026 年。好认也好建，但只核到资料性照片。
- **森林之神 Tāne Mahuta**（北地，-35.6010, 173.5274）：最大的贝壳杉，[林中仰拍](https://www.flickr.com/photos/138712277@N04/40238721362/)。在密林里，看不到开阔的天空，不做。

## 优先做的

|     | 地标                                                                                | 类型         | 难度 |
| --- | ----------------------------------------------------------------------------------- | ------------ | ---- |
| 1   | [大教堂湾 Cathedral Cove](#1-大教堂湾-cathedral-cove)                               | 海蚀洞与岩柱 | 高   |
| 2   | [莫图基基礁岩 Motukiekie](#2-莫图基基礁岩-motukiekie)                               | 礁石群       | 中   |
| 3   | [三姐妹岩 Three Sisters](#3-三姐妹岩-three-sisters)                                 | 海蚀柱       | 中   |
| 4   | [隧道海滩拱门 Tunnel Beach](#4-隧道海滩拱门-tunnel-beach)                           | 海蚀拱       | 中   |
| 5   | [特雷瓦雷瓦桥 Te Rewa Rewa Bridge](#5-特雷瓦雷瓦桥-te-rewa-rewa-bridge)             | 拱桥         | 中   |
| 6   | [奥克兰海港大桥 Auckland Harbour Bridge](#6-奥克兰海港大桥-auckland-harbour-bridge) | 桁架拱桥     | 高   |
| 7   | [新布赖顿栈桥 New Brighton Pier](#7-新布赖顿栈桥-new-brighton-pier)                 | 栈桥         | 低   |

### 1. 大教堂湾 Cathedral Cove

科罗曼德，特霍霍岩 -36.8271, 175.7896；拱洞在其南约 150 米的岬角

- **值得拍的：** 从尖拱形的海蚀洞里往外看特霍霍岩，日出时洞壁被照亮。
- **现状（截图，特霍霍岩高程 6 米，实测 33.8 米）：** 拱洞的位置是一道实心的坡，特霍霍岩成了沙滩上的小鼓包。
- **建模要点：** 洞与岩要一起做，构图就是「框」与「主体」。洞的内壁没有实测，要从照片重建，是这份清单里较难的一处。
- **照片：** [晨光剪影](https://www.flickr.com/photos/143093608@N05/39741499993/) · [长曝光](https://www.flickr.com/photos/100620471@N06/49390070081/) · [洞中看岩](https://www.flickr.com/photos/7272097@N08/3676382623/) · [洞中看岩，CC](https://commons.wikimedia.org/wiki/File:Te_Hoho_Rock_05.jpg) · [晨光中的岩，CC](https://commons.wikimedia.org/wiki/File:Flickr_-_brewbooks_-_Seastack_at_Cathedral_Cove,_early_morning.jpg)
- **注意：** 步道 [2026 年 1 月底刚重开](https://www.1news.co.nz/2026/01/31/popular-cathedral-cove-doc-track-to-reopen/)，拱下仍是落石风险区，保育部不建议停留。

### 2. 莫图基基礁岩 Motukiekie

西海岸，-42.3258, 171.2641

- **值得拍的：** 退潮的湿沙滩上几座尖礁的日落倒影，还有从海蚀洞里往外拍的。
- **现状（截图，高程 9.5 米，实测 25.3 米）：** 主岩是个圆丘，旁边是几个低矮小尖，认不出原样。
- **建模要点：** 至少三组岩柱，要整群做，间距决定倒影构图。湿沙滩的反光引擎画不出来。
- **照片：** [日落倒影](https://www.flickr.com/photos/nzwild/25656418578/) · [洞内看日落](https://www.flickr.com/photos/nzwild/41384224655/) · [日落](https://www.flickr.com/photos/57621754@N08/46143499815/) · [海星与岩柱](https://www.flickr.com/photos/matthewcolman/32279491347/) · [航拍，CC](https://commons.wikimedia.org/wiki/File:MotukiekieRocksNov292024_01.jpg) · [岸侧，CC](https://commons.wikimedia.org/wiki/File:Twelve_Mile_Bluff_MRD_03.jpg)

### 3. 三姐妹岩 Three Sisters

塔拉纳基通阿波鲁图，-38.8189, 174.5816

- **值得拍的：** 细高的海蚀柱、退潮的倒影与夕阳，晴天远处有塔拉纳基山。
- **现状（截图）：** 岩柱都没有，只有后面的海崖。实测里柱顶约 33 米。
- **建模要点：** **形状一直在变。**[官方旅游网站](https://www.newzealand.com/nz/feature/three-sisters-and-the-elephant/)现在写的是两根，旁边的象岩也在 [2016 年断了鼻子](https://www.stuff.co.nz/national/87179333/elephant-rock-reportedly-loses-its-trunk)。动手前要找近一两年的照片，并查实测高程的采集日期。
- **照片：** [夕阳剪影](https://www.flickr.com/photos/blagov58/51261759249/) · [暴风前夕阳](https://www.flickr.com/photos/133692007@N02/54089476007/) · [黑白倒影](https://www.flickr.com/photos/maloe4/6375218685/) · [拱](https://www.flickr.com/photos/michaelandanita/11055624175/)

### 4. 隧道海滩拱门 Tunnel Beach

但尼丁，-45.9217, 170.4596

- **值得拍的：** 伸进海里的砂岩岬角，根部有一个天然拱门，拍日出、日落与大浪。
- **现状（截图，高程 8.5 米，实测约 25 米）：** 一道圆缓的矮坡，没有悬崖，也没有拱门。
- **建模要点：** 崖壁是直立的，拱洞在岬角前段。外形用 1 米实测，洞用照片补。
- **照片：** [日落](https://www.flickr.com/photos/chris_gin/6343386198/) · [黑白长曝光](https://www.flickr.com/photos/danial_abdullah/24556771763/) · [日出全景](https://photolibrary.derekmorrison.co.nz/images/022093689-sunrise-at-tunnel-beach-dunedin-new-zealand) · [拱门近景，CC](https://commons.wikimedia.org/wiki/File:Rock_arch_south_of_Tunnel_Beach.jpg) · [岬角全貌，CC](https://commons.wikimedia.org/wiki/File:Cliffs_around_Tunnel_Beach.jpg)

### 5. 特雷瓦雷瓦桥 Te Rewa Rewa Bridge

新普利茅斯，-39.0378, 174.1123

- **值得拍的：** 像鲸骨又像浪头的白色步行桥，从桥头看过去，塔拉纳基山正好在拱里。
- **现状（截图）：** 一座带桥墩的普通小梁桥。
- **建模要点：** 单侧斜拱加 19 根弯肋，[跨度约 69 米](https://en.wikipedia.org/wiki/Te_Rewa_Rewa_Bridge)，拱高约 10 米。桥的朝向决定山在不在框里，必须准。
- **照片：** [日出与雪山](https://rachstewartprints.com/shop/p/te-rewa-rewa-bridge-new-plymouth-taranaki) · [与塔拉纳基山](https://www.flickr.com/photos/blackdiamondimages/5554555249/) · [桥面](https://www.flickr.com/photos/24517262@N06/51720553761/) · [山在拱中，CC](https://commons.wikimedia.org/wiki/File:Te_Rewa_Rewa_Bridge,_New_Plymouth_%2814177934443%29_%282%29.jpg) · [侧面，CC](https://commons.wikimedia.org/wiki/File:Te_Rewa_Rewa_Bridge_%288390673141%29.jpg)

### 6. 奥克兰海港大桥 Auckland Harbour Bridge

-36.8293, 174.7465

- **值得拍的：** 水面倒影里的拱形桁架与夜灯，与天空塔同框。
- **现状（截图）：** 一条平板桥面，下面是一排密集的桥墩。没有拱，也没有桁架。
- **建模要点：** 全长约 1020 米，[主跨 243.8 米](https://en.wikipedia.org/wiki/Auckland_Harbour_Bridge)，最高处离水面约 64 米。先做主跨的桁架拱与正确的墩位，两侧加宽的箱梁较简单。桥上灯光秀[按节日排期](https://ourauckland.aucklandcouncil.govt.nz/events/2026/11/vector-lights/)，平时的灯色要另查。
- **照片：** [蓝色夜灯](https://www.flickr.com/photos/geoffwatt/17116332762/) · [阴天全貌](https://www.flickr.com/photos/80651083@N00/3162124340/) · [日落，CC](https://commons.wikimedia.org/wiki/File:Auckland_Harbour_Bridge_Sunset.jpg) · [夜景，CC](https://commons.wikimedia.org/wiki/File:Auckland_Harbour_Bridge_at_night.jpg) · [与天空塔，CC](https://commons.wikimedia.org/wiki/File:Auckland_City,_Harbour_Bridge_%5E_Skytower_at_night_-_Flickr_-_111_Emergency.jpg)

### 7. 新布赖顿栈桥 New Brighton Pier

基督城，-43.5064, 172.7332

- **值得拍的：** 从桥下看一排桥墩伸向海里，日出剪影与湿沙倒影。
- **现状（截图）：** 有一条细长的平板，看不到桥墩。
- **建模要点：** [长 300 米](https://ccc.govt.nz/parks-and-gardens/explore-parks/coast-and-plains/new-brighton-north-and-south/new-brighton-pier)，喇叭形单柱墩等距排列，桥头外张成平台。桥面实测约 9 米高。重复构件多，做起来很快。
- **照片：** [黎明倒影](https://www.flickr.com/photos/142819304@N08/49031669692/) · [日出剪影](https://www.flickr.com/photos/seabirdnz/42800018345/) · [夜灯](https://www.flickr.com/photos/11636079@N02/3595947843/) · [桥墩日出，CC](https://commons.wikimedia.org/wiki/File:Dawn_New_Brighton_Pier._NZ_%2833736189201%29.jpg) · [桥下，CC](https://commons.wikimedia.org/wiki/File:New_Brighton_Pier_during_the_sunset,_Christchurch,_New_Zealand.jpg)

## 其次

缺口也核过（只有穆勒小屋是推断），但名气、作品数量或性价比稍逊。

### 岩石

| 地标                                                                | 值得拍的                               | 现状                                                                 | 照片                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 普纳凯基千层岩 Pancake Rocks<br>西海岸，-42.1145, 171.3265          | 一层层叠起来的石灰岩柱，日落时的喷水孔 | 截图：长草的缓坡岬角，没有层理、竖井与喷水孔。工作量大，所以放在这里 | [日落喷水孔](https://www.flickr.com/photos/annagorin/20930784620/) · [暮色](https://www.flickr.com/photos/zarphag/22166976861/) · [岩柱近景，CC](https://commons.wikimedia.org/wiki/File:2019-01-10_105301_Pancake_Rocks_anagoria.JPG) · [海蚀坑，CC](https://commons.wikimedia.org/wiki/File:Pancake_Rocks_%26_Blowholes,_Punakaiki.jpg) |
| 姆里怀海柱 Muriwai<br>奥克兰，-36.8334, 174.4243                    | 塘鹅群栖的平顶海柱与塔斯曼海日落       | 截图：一个小圆丘。高程 13.5 米，实测 25.7 米                         | [塘鹅与落日](https://www.flickr.com/photos/hhsp/6233282351/) · [CC](https://commons.wikimedia.org/wiki/File:Muriwai_Beach_gannet_colony.jpg)                                                                                                                                                                                              |
| 岩中洞 Motukōkako（Hole in the Rock）<br>岛屿湾，-35.1650, 174.3396 | 船能穿过的海蚀洞                       | 截图：全岛外形是对的，缺洞。只需在南端开洞                           | [洞与岛](https://www.flickr.com/photos/snuffy/32798705896/) · [洞口正面](https://www.flickr.com/photos/dickjohnson/53551767071/)                                                                                                                                                                                                          |
| 法夫郡岩 Fifeshire Rock<br>尼尔森，-41.2714, 173.2571               | 港口外的孤岩，黎明与夜灯               | 截图：海面下一块淡影。高程 2 米，实测 13 米                          | [黎明与夜灯](https://www.flickr.com/photos/39489005@N05/33183127080/)                                                                                                                                                                                                                                                                     |
| 象岩群 Elephant Rocks<br>奥塔哥邓特伦，-44.8942, 170.6558           | 草地上散落的圆润巨石，星空前景         | 高程：总高对，单块巨石分不出                                         | [草地与岩](https://www.flickr.com/photos/50698044@N00/9755742244/) · [近景，CC](https://commons.wikimedia.org/wiki/File:Elephant_Rocks_in_Waitaki_Valley,_New_Zealand.jpg) · [航拍，CC](https://commons.wikimedia.org/wiki/File:ElephantRocksNov232024_01.jpg)                                                                            |
| 城堡山 Kura Tāwhiti<br>坎特伯雷，-43.2270, 171.7170                 | 山坡上成片的石灰岩塔，夜空与雪天       | 截图：只有长草的山坡和几处模糊凸起                                   | [夜](https://www.flickr.com/photos/zarphag/12318322095/) · [白天](https://www.flickr.com/photos/volvob12b/47037100012/) · [黑白](https://www.flickr.com/photos/geofftrotter/15434106832/)                                                                                                                                                 |
| 奥马拉马黏土崖 Clay Cliffs<br>坎特伯雷，-44.4886, 169.8663          | 尖塔状的沟壑崖壁，晨光偏金             | 高程：总高对，尖塔与沟壑画不出                                       | [崖壁](https://www.flickr.com/photos/blagov58/50818537413/) · [晨光，CC](https://commons.wikimedia.org/wiki/File:Clay_Cliffs_in_early_morning_light.jpg) · [崖内，CC](https://commons.wikimedia.org/wiki/File:Clay_Cliffs_amphitheatre_in_the_morning.jpg)                                                                                |

### 灯塔

| 灯塔                                                      | 值得拍的                               | 现状                               | 照片                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------- | -------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 卡蒂基角灯塔 Katiki Point<br>奥塔哥，-45.3919, 170.8662   | 草坡上的木造小白塔，暖光时分           | 截图：两个素面方柱。实高约 8 米    | [暖光](https://www.flickr.com/photos/philbraithwaitenz/48811645033/) · [塔身](https://www.flickr.com/photos/blackdiamondimages/53069641479/)                                                                                                                                                                             |
| 泰阿罗阿角灯塔 Taiaroa Head<br>奥塔哥，-45.7737, 170.7288 | 红顶白塔与信天翁栖息的崖顶             | 截图：带窗的方楼                   | [塔与小屋](https://www.flickr.com/photos/volvob12b/30709024793/) · [近景，CC](https://commons.wikimedia.org/wiki/File:Taiaroa_Head_lighthouse.jpg) · [空中，CC](https://commons.wikimedia.org/wiki/File:Dunedin_EM1B6942_%2840057642753%29.jpg)                                                                          |
| 豆岩灯塔 Bean Rock<br>奥克兰，-36.8333, 174.8311          | 立在海里的木腿小屋，背后是朗伊托托火山 | 截图：贴着水面的两层小楼，没有支腿 | [黑白极简](https://www.flickr.com/photos/67654596@N04/6784711850/) · [海面](https://www.flickr.com/photos/kiwiclanger/7309837054/) · [CC 1](https://commons.wikimedia.org/wiki/File:Bean_Rock_Lighthouse_59092-Auckland.jpg) · [CC 2](https://commons.wikimedia.org/wiki/File:Beam_Rock_Lighthouse_%285642733096%29.jpg) |
| 阿卡罗阿灯塔 Akaroa<br>坎特伯雷，-43.8124, 172.9565       | 湾边的六角小木塔                       | 截图：一个褐色方盒                 | [塔身 1](https://www.flickr.com/photos/volvob12b/30764797087/) · [塔身 2](https://www.flickr.com/photos/volvob12b/9383169754/)                                                                                                                                                                                           |

### 栈桥与水边

引擎不画没有登记成道路桥的栈桥。这几处结构相近，写一套参数化栈桥就能一起做。

| 地标                                                            | 值得拍的                                 | 现状                                                                                                                          | 照片                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 罗托伊蒂湖克尔湾栈桥 Kerr Bay<br>尼尔森湖区，-41.8067, 172.8439 | 对着山谷的木栈桥，晨昏长曝光             | 截图：没有                                                                                                                    | [长曝光](https://www.flickr.com/photos/clasch/14879967349/) · [雾云](https://www.flickr.com/photos/black_friction/947830204/) · [白天](https://www.flickr.com/photos/keefhwebdesigns/53987342718/)                                                                                                                  |
| 格林诺奇码头与柳树 Glenorchy<br>奥塔哥，-44.8515, 168.3815      | 湖中一排柳树、栈桥与红色小屋，背后是雪山 | 截图：码头没有，红屋是黑色矮盒，柳树一带是成片针叶树                                                                          | [柳树日出](https://www.flickr.com/photos/winstontan/22003335426/) · [柳树倒影](https://www.flickr.com/photos/josbuurmansphotography/53064796826/) · [码头长曝光](https://www.flickr.com/photos/47273128@N08/38238981671/) · [码头，CC](https://commons.wikimedia.org/wiki/File:Glenorchy,_NZ_%2812148447354%29.jpg) |
| 托拉加湾码头 Tolaga Bay Wharf<br>吉斯伯恩，-38.3805, 178.3208   | 伸进海里的 660 米混凝土长桥，正对白崖    | 截图：没有。**2023 年风灾后关闭，[当时计划只重开一半](https://gdc.govt.nz/council/news/december/tolaga-bay-wharf)，现状要查** | [俯瞰](https://www.flickr.com/photos/33201468@N04/8518579282/) · [桥面，CC](https://commons.wikimedia.org/wiki/File:Tolaga_Bay_Wharf.jpg) · [桥墩，CC](https://commons.wikimedia.org/wiki/File:TolagaBay_Wharf.jpg)                                                                                                 |
| 达利码头 Daly's Wharf<br>阿卡罗阿，-43.8047, 172.9656           | 尖顶小亭与港湾日落                       | 截图：没有                                                                                                                    | [日落](https://www.flickr.com/photos/volvob12b/51321215119/) · [阴天全貌](https://www.flickr.com/photos/grey_albatross/36635588751/)                                                                                                                                                                                |
| 珍妮·塞登号沉船 Janie Seddon<br>莫图伊卡，-41.1236, 173.0258    | 滩涂上的锈船，倒影与暮云                 | 截图：没有。船体还在锈蚀，要用新照片                                                                                          | [倒影长曝光，CC](https://commons.wikimedia.org/wiki/File:Janie_Seddon_24584719531_06.jpg) · [暮云，CC](https://commons.wikimedia.org/wiki/File:Janie_Seddon_0371.jpg) · [白天](https://www.flickr.com/photos/vibeke/25529123002/)                                                                                   |

### 建筑

| 地标                                                         | 值得拍的                               | 现状                                                                                                                                                              | 照片                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 但尼丁火车站<br>-45.8753, 170.5090                           | 黑白石材的华丽立面，蓝调时分的泛光照明 | 截图：两层平顶长楼，没有钟楼与尖塔                                                                                                                                | [蓝调夜景](https://www.flickr.com/photos/kanmax/16310980305/) · [花坛](https://www.flickr.com/photos/volvob12b/16275410441/) · [夜景，CC](https://commons.wikimedia.org/wiki/File:Dunedin_Railway_Station_at_night.jpg) · [立面，CC](https://commons.wikimedia.org/wiki/File:Dunedin_NZ7_3294_%2846108481275%29.jpg) |
| 罗托鲁阿博物馆（旧浴场）<br>-38.1356, 176.2591               | 都铎式木构立面与水池倒影               | 截图：四层平顶长楼。[加固工程 2026 年 9 月完成](https://www.1news.co.nz/2026/09/29/very-close-2m-boost-brings-rotorua-museum-reopening-in-sight/)，还没有重开日期 | [池面](https://www.flickr.com/photos/myplanetexperience/6648086755/) · [正面](https://www.flickr.com/photos/91637676@N05/8426847427/) · [正面，CC](https://commons.wikimedia.org/wiki/File:Rotorua_Museum,_Zeelanda_Berria.jpg)                                                                                      |
| 拉纳克城堡 Larnach Castle<br>但尼丁，-45.8618, 170.6273      | 夜间泛光的石砌塔楼与花园               | 截图：四层平顶楼，没有塔楼与回廊                                                                                                                                  | [花园与正面](https://www.flickr.com/photos/129023979@N05/51310620789/) · [夜景，CC](https://commons.wikimedia.org/wiki/File:Castle_Larnach_Exterior_3.jpg) · [全貌，CC](https://commons.wikimedia.org/wiki/File:Larnach_Castle,_Dunedin,_New_Zealand.jpg)                                                            |
| 纸板大教堂 Cardboard Cathedral<br>基督城，-43.5323, 172.6431 | 坂茂设计的三角形正面与彩色玻璃         | 截图：三层平顶楼，没有三角形屋顶                                                                                                                                  | [正面](https://www.flickr.com/photos/volvob12b/8932951688/) · [暮色，CC](https://commons.wikimedia.org/wiki/File:Cardboard_Cathedral,_Christchurch,_New_Zealand.jpg) · [夜景，CC](https://commons.wikimedia.org/wiki/File:Christchurch_Cardboard_Cathedral_at_night,_May_2025.jpg)                                   |
| 劳科科雷教堂 Raukokore<br>丰盛湾，-37.6391, 177.8784         | 海边孤零零的白色尖塔教堂               | 截图：两层平顶楼，没有尖塔                                                                                                                                        | [阴云](https://www.flickr.com/photos/alexschwab/7929117608/) · [暮云](https://www.flickr.com/photos/eekaphot/429098171/) · [与山海](https://www.flickr.com/photos/flyingkiwigirl/29462443757/)                                                                                                                       |
| 一树山方尖碑 One Tree Hill<br>奥克兰，-36.9001, 174.7832     | 火山顶上的碑，黄昏剪影，全城可见       | 截图：山顶没有碑。实高约 31 米                                                                                                                                    | [暮色](https://www.flickr.com/photos/chris_gin/2443837648/) · [草坡与碑](https://www.flickr.com/photos/kesara_rathnayake/8579887452/) · [碑身](https://www.flickr.com/photos/bmwelby/8724499206/)                                                                                                                    |
| 约翰山天文台 Mt John<br>特卡波，-43.9873, 170.4641           | 银色圆顶与银河                         | 截图：两层长楼，没有圆顶                                                                                                                                          | [银河与圆顶，CC](https://commons.wikimedia.org/wiki/File:Mt_John_Observatory_%28fig716_wj7c9850a%29.jpg) · [圆顶与湖](https://www.flickr.com/photos/volvob12b/9618676129/)                                                                                                                                           |
| 穆勒小屋 Mueller Hut<br>库克山，-43.7211, 170.0646           | 雪线上的红色山屋，日出时的塞夫顿峰     | 推断：长方平顶楼。缺红色与架空的平台                                                                                                                              | [日落，CC](https://commons.wikimedia.org/wiki/File:Mueller_Hut_during_the_sunset,_Aoraki_-_Mount_Cook_National_Park,_New_Zealand.jpg) · [日出全景，屋很小，CC](https://commons.wikimedia.org/wiki/File:Mueller_Hut_with_Mt_Sefton_and_Aoraki_%28Mt_Cook%29_during_the_sunrise.jpg)                                   |

### 桥

| 地标                                                        | 值得拍的                        | 现状                                 | 照片                                                                                                                                                                                 |
| ----------------------------------------------------------- | ------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 马卡托特铁路高架桥 Makatote<br>鲁阿佩胡，-39.2660, 175.3899 | 79 米高的红色钢塔架桥与蒸汽火车 | 截图：普通梁桥加几根细墩，没有钢塔架 | [钢架](https://www.flickr.com/photos/97201328@N02/41081988382/) · [列车通过，CC](https://commons.wikimedia.org/wiki/File:GVR_DBR_1254_and_DC_4818_crossing_the_Makatote_Viaduct.jpg) |

## 暂缓的

**缺口存在，但照片、现状或前景还不确定：**

- **胡克谷新吊桥：** 旧的第二吊桥 2025 年 4 月关闭，[189 米的新桥](https://www.doc.govt.nz/news/media-releases/2026-media-releases/aorakimount-cook-suspension-bridge-open-date-revealed/) 2026 年 7 月才开放。它正对库克山，值得做，但我还没有核到新桥的风光作品。旧桥的照片都已过时。
- **汤加里罗城堡酒店：** [外观](https://commons.wikimedia.org/wiki/File:20250125-L1020221.jpg)与雪山很上镜，但 2023 年停业，[是否保留还没有定](https://www.doc.govt.nz/news/media-releases/2026-media-releases/call-for-proposals-to-restore-the-historic-chateau-tongariro/)。
- **奥帕拉拉石灰岩拱：** [大拱](https://www.flickr.com/photos/pdoteter/5852781401/)、[莫里亚之门](https://www.flickr.com/photos/atlapix/33397107310/)都很好看，但在密林里，看不到天空，对拍摄规划用处不大。
- **只核到资料性照片：** 福尔温德角灯塔（[CC](https://commons.wikimedia.org/wiki/File:Cape_Foulwind_Lighthouse.jpg)）、[老彭卡罗灯塔](https://www.flickr.com/photos/77601153@N00/4059616068/)、[奥马鲁萨姆特码头的鸬鹚](https://www.flickr.com/photos/carol_green/3473098312/)。
- **马普里卡湖与蒂阿瑙的栈桥：** [前者](https://www.flickr.com/photos/garry61/5971088487/)、[后者](https://www.flickr.com/photos/robertschirato/53299866809/)都有好照片，位置与现状没有查，可以跟着参数化栈桥一起做。
- **狗岛灯塔、马努考角灯塔：** 还没有找到能核对的风光照片。

## 不建议做的

- **建筑轮廓已经够用：** 看过截图，下面几处远看都认得出，只缺近景细节与夜灯。
  - 奥克兰天空塔：由 26 个分段体块拼成，天际线对。[车流夜景](https://www.flickr.com/photos/chris_gin/2197585153/) · [海上天际线，CC](https://commons.wikimedia.org/wiki/File:Auckland_CBD_skyline_from_Waitemata_Harbour_entrance.jpg)
  - 惠灵顿蜂巢大楼：层层收小的圆台已经成形。[夜景，CC](https://commons.wikimedia.org/wiki/File:Beehive_and_Parliament_House_at_night.jpg)
  - 惠灵顿国家战争纪念钟楼：细高方塔，高度与顶盖都对。[黎明，CC](https://commons.wikimedia.org/wiki/File:Puke_Ahu_Wellington_ANZAC_dawn_ceremony_Apr_2026.jpg)
- **奥蒂拉高架桥：** 本来就是混凝土梁桥，弯度与桥墩都画对了。[云雾，CC](https://commons.wikimedia.org/wiki/File:Otira_Viaduct_09.jpg)
- **地形已经够用：** 皮哈的狮子岩（高程 99.5 米，实测 104 米）、新普利茅斯的糖面包岩群。米特峰、库克山、塔拉纳基山这类山体同样靠地形，不需要精模。
- **已经不在了：** 但尼丁圣克莱尔海滩的木桩很有名，但[最后一根也已被冲走](https://www.odt.co.nz/news/dunedin/last-pole-groyne-has-washed-away)。
- **有权利顾虑：** 陶波湖矿湾的毛利岩雕是现代艺术家的作品，牵涉著作权与文化许可。

## 做的时候要注意

- **没有 1 米高程的：** 格林诺奇码头所在的图幅、狗岛。
- **会塌的先查年份：** 三姐妹岩一直在变，先看那一幅是哪年测的。
- **灯塔光束与湿沙倒影：** 引擎都没有，莫图基基、三姐妹、新布赖顿的好照片都靠退潮后的反光沙面。
- **会遮挡的树：** 瓦纳卡与格林诺奇的湖岸画成了成片针叶树，要一起登记 `clearings`。

## 还没有验证的

- 标「高程」「推断」的没有渲染，其余大多只拍了一个机位，也没有看夜景。
- 树的坐标取自 OpenStreetMap 与新西兰名木登记，没有用航片核对。
- 尺寸与年份大多来自维基百科和官方网页，没有查图纸。
