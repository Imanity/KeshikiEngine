/** 一项数据来源。新增数据源时在此登记，应用据此生成署名页。 */
export interface Credit {
  /** 用途 */
  use: string;
  name: string;
  url: string;
  /** 许可证或使用条件 */
  terms: string;
  /** 所做的改动 */
  changes?: string;
  /** 来源方指定的致谢或引用，保留原文 */
  statement?: string;
  /** 原文的语言，不写时为英文 */
  language?: 'en' | 'ja';
}

/** 使用天气数据的地方都要显示 */
export const WEATHER_CREDIT = {
  use: '天气预报与往年云量',
  name: 'Open-Meteo',
  url: 'https://open-meteo.com/',
  terms: 'CC BY 4.0',
  changes: '云的形状由云量示意生成；沙尘的多少由近地面的浓度推算',
  statement:
    'Weather data by Open-Meteo.com. Contains Copernicus Atmosphere Monitoring Service information. Generated using Copernicus Climate Change Service information.',
};

/** 显示极光的地方都要注明 */
export const AURORA_CREDIT = {
  use: '地磁活动预报',
  name: '美国国家海洋和大气管理局空间天气预报中心（NOAA SWPC）',
  url: 'https://www.swpc.noaa.gov/',
  terms: '公有领域',
  changes: '由 Kp 推算极光的位置与平均亮度；弧与褶皱的形状为示意',
};

const SOLAR_FLUX_CREDIT = {
  use: '太阳活动，决定气辉的亮度',
  name: '美国国家海洋和大气管理局空间天气预报中心（NOAA SWPC）',
  url: 'https://www.swpc.noaa.gov/products/solar-cycle-progression',
  terms: '公有领域',
  changes: '由逐月的太阳射电流量推算气辉的平均亮度',
};

/** 画出积雪或当季地表颜色的地方都要注明 */
export const SENTINEL_CREDIT = {
  use: '积雪与当季的地表颜色',
  name: 'Copernicus Sentinel-2，欧盟与 ESA；Element 84 与 AWS 提供存档',
  url: 'https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice',
  terms: '开放数据，须按年份署名',
  changes:
    '积雪取自地物分类，地表颜色以当季与 2020 年影像之比修正，都由多日影像拼成；云与阴影遮住的部分为推算',
  statement: 'Contains modified Copernicus Sentinel data [2018–present].',
};

/** 画面中的积雪经雪深推算时都要注明 */
export const SNOW_DEPTH_CREDIT = {
  use: '卫星影像之后积雪的变化',
  name: 'Open-Meteo；ERA5-Land，Copernicus Climate Change Service',
  url: 'https://open-meteo.com/',
  terms: 'CC BY 4.0',
  changes: '由雪深的增减推算哪些地面重新被雪盖住、哪些已经化完',
  statement:
    'Weather data by Open-Meteo.com. Generated using Copernicus Climate Change Service information.',
};

/** 显示潮位的地方都要注明 */
export const TIDE_CREDIT = {
  use: '潮汐',
  name: 'Open-Meteo；E.U. Copernicus Marine Service，MeteoFrance SMOC',
  url: 'https://open-meteo.com/en/docs/marine-weather-api',
  terms: 'CC BY 4.0，须致谢',
  changes: '由逐时的海面高度作调和分析，据此推算其他日期；不可用于航海',
  statement:
    'Generated using E.U. Copernicus Marine Service Information (https://doi.org/10.48670/moi-00017, https://doi.org/10.48670/moi-00016)',
};

/** 画出涌浪的地方都要注明 */
export const SWELL_CREDIT = {
  use: '涌浪预报',
  name: 'Open-Meteo；E.U. Copernicus Marine Service，MeteoFrance MFWAM',
  url: 'https://open-meteo.com/en/docs/marine-weather-api',
  terms: 'CC BY 4.0，须致谢',
  changes: '由有效波高、周期与方向叠加出几列波，波形为示意',
  statement:
    'Generated using E.U. Copernicus Marine Service Information (https://doi.org/10.48670/moi-00017)',
};

/** 画出建筑的地方都要注明 */
export const BUILDING_CREDIT = {
  use: '建筑的轮廓、高度与屋顶',
  name: '© OpenStreetMap 贡献者、Microsoft 等，Overture Maps Foundation 汇集',
  url: 'https://docs.overturemaps.org/attribution/',
  terms: 'ODbL 1.0',
  changes: '拉伸成立体；没有高度的按类别与占地面积估计，外墙、窗户与灯光为示意',
};

/** 画出实测的城市模型时都要注明；原文的写法见其网站的使用条款 */
export const MODEL_CREDIT = {
  use: '日本城市的实景外观',
  name: '国土交通省 PLATEAU 与各地方公共团体的 3D 都市模型',
  url: 'https://www.mlit.go.jp/plateau/',
  terms: '公共データ利用規約 1.0，与 CC BY 4.0 兼容',
  changes: '整体移到地形上，除去照片中的光照后重新计算；近处的外墙与窗灯为示意',
  statement: '「国土交通省 PLATEAU ウェブサイト」（https://www.mlit.go.jp/plateau/）を加工して作成',
  language: 'ja' as const,
};

/** 画出地标的精细模型时都要注明；每座的参考资料见链接中的登记 */
export const LANDMARK_CREDIT = {
  use: '地标的精细模型',
  name: 'Tamatamatori；位置与朝向参照 © OpenStreetMap 贡献者；千贯门、牛着岩、爪木埼灯台与新西兰的礁石、圆石、山头、灯塔、教堂与孤树取自静冈县 VIRTUAL SHIZUOKA、Toitū Te Whenua LINZ；东京门大桥两岸的位置与标高取自东京都デジタルツイン実現プロジェクト 区部点群データ；鸟居、圆月岛、两处二见浦与犬吠埼、角岛、日御碕灯台、忠灵塔、第一只见川桥梁、幣舞桥与ケンとメリーの木的位置取自国土地理院航空照片，Cosmo Clock 21 与名古屋电视塔的取自其航空照片与矢量瓦片，八坂之塔的取自国土交通省 PLATEAU，大洗、桥杭岩、蜡烛岛与秋谷的礁石，以及二见浦、云见、秋谷、犬吠埼、角岛、日御碕的岸上与忠灵塔、青岸渡寺三重塔、第一只见川桥梁、幣舞桥的四周取自国土地理院高程；幣舞桥「道东的四季」铜像的原作为舟越保武、佐藤忠良、柳原義達、本郷新',
  url: 'https://github.com/Imanity/KeshikiEngine/tree/main/landmarks',
  terms: 'CC BY 4.0',
  changes: '由点云、高程、航拍与照片重新建模；材质的颜色与夜间照明为示意',
  statement:
    '地理院タイル（標高タイル（基盤地図情報数値標高モデル）、全国最新写真（シームレス））（https://maps.gsi.go.jp/development/ichiran.html）を加工して作成',
  language: 'ja' as const,
};

/** 画出树林的地方都要注明；树高与林型另见 CREDITS */
export const FOREST_CREDIT = {
  use: '哪里是树林',
  name: 'ESA WorldCover 2021',
  url: 'https://esa-worldcover.org/',
  terms: 'CC BY 4.0',
  changes: '在林地内种下示意的树，每棵的位置、粗细与枝叶都不是实测',
  statement:
    '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
};

const CANOPY_CREDITS = [
  {
    use: '树高',
    name: 'Copernicus DEM GLO-30',
    url: 'https://doi.org/10.5270/ESA-c5d3d65',
    terms: '免费使用，须署名',
    changes: '与地面高程相减，推算林冠的高度',
    statement:
      '© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved',
  },
  {
    use: '针叶树与阔叶树的比例',
    name: 'MODIS 地表覆盖 MCD12Q1，NASA；经 NASA GIBS 提供',
    url: 'https://doi.org/10.5067/MODIS/MCD12Q1.061',
    terms: '开放数据，须致谢',
  },
];

/** 铺在地形上的影像 */
const GROUND_IMAGERY_CREDIT = {
  use: '地表的颜色',
  name: 'EOxCloudless 2020，EOX IT Services GmbH；Copernicus Sentinel-2',
  url: 'https://cloudless.eox.at/',
  terms: 'CC BY-NC-SA 4.0',
  changes: '换算为反射率后铺在地形上，重新计算光照；近处另加示意的细节',
  statement:
    'EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020)',
};

export const CREDITS: { title: string; credits: Credit[] }[] = [
  {
    title: '星空影像',
    credits: [
      {
        use: '深空影像',
        name: 'Digitized Sky Survey，STScI/NASA；彩色合成与 HiPS 由 CDS 制作',
        url: 'https://archive.stsci.edu/dss/copyright.html',
        terms: 'CC BY-NC-SA 4.0；HiPS 为 ODbL 1.0',
        changes: '按恒星标定亮度，扣除底片底色与亮星光晕，红光改以 Hα 实测为准',
      },
      {
        use: '过曝天体的替代影像',
        name: 'Sloan Digital Sky Survey DR9，经 CDS 的 hips2fits 截取',
        url: 'https://www.sdss.org/collaboration/image-use-policy/',
        terms: 'SDSS 数据为公有领域；HiPS 为 ODbL 1.0',
        changes: '由 g、r 波段合成颜色并标定亮度，抹去星表中已有的恒星',
        statement: 'This research made use of hips2fits, a service provided by CDS.',
      },
      {
        use: '银河底图',
        name: 'Deep Star Maps 2020，NASA/GSFC Scientific Visualization Studio；Gaia DR2：ESA/Gaia/DPAC',
        url: 'https://science.nasa.gov/svs/deep-star-maps-2020',
        terms: 'NASA 素材，须署名',
        changes: '只取没有单独绘制的恒星，并标定亮度',
      },
      {
        use: 'Hα 星云，北天',
        name: 'NSNS DR0.2，Stefan Ziegenbalg；以 WHAM 标定',
        url: 'https://www.simg.de/nebulae3/dr0_2',
        terms: 'CC BY-NC-SA 4.0',
        changes: '与下一项拼合成一张全天图',
        statement: 'doi:10.3847/2515-5172/adfec7',
      },
      {
        use: 'Hα 星云，南天',
        name: 'Finkbeiner 2003，由 WHAM、VTSS、SHASSA 合成',
        url: 'https://faun.rc.fas.harvard.edu/dfink/skymaps/halpha/',
        terms: 'HiPS 为 ODbL 1.0，须引用论文',
        statement: 'Finkbeiner, D. P. 2003, ApJS, 146, 407',
      },
    ],
  },
  {
    title: '天体目录',
    credits: [
      {
        use: '恒星的位置、星等与颜色',
        name: 'HYG Database 与 AT-HYG Database，David Nash',
        url: 'https://codeberg.org/astronexus/athyg',
        terms: 'CC BY-SA 4.0',
        changes: '取 11 等以内，重新编码；所得文件沿用同一许可证',
      },
      {
        use: '深空天体',
        name: 'OpenNGC，Mattia Verga',
        url: 'https://github.com/mattiaverga/OpenNGC',
        terms: 'CC BY-SA 4.0',
        changes: '补充中文名与日文名；所得文件沿用同一许可证',
      },
      {
        use: '恒星与深空天体的日文名',
        name: '维基数据',
        url: 'https://www.wikidata.org/wiki/Wikidata:Licensing',
        terms: 'CC0 1.0',
      },
      {
        use: '星座的日文名',
        name: '国立天文台 历计算室',
        url: 'https://eco.mtk.nao.ac.jp/koyomi/faq/constellations.html',
        terms: '事实数据，注明出处',
      },
      {
        use: '星座连线与恒星中文名',
        name: 'Stellarium 的星空文化数据',
        url: 'https://github.com/Stellarium/stellarium/tree/master/skycultures',
        terms: 'CC BY-SA 4.0',
        changes: '重新编码；所得文件沿用同一许可证',
      },
    ],
  },
  {
    title: '太阳系',
    credits: [
      {
        use: '月面',
        name: 'CGI Moon Kit，NASA/GSFC Scientific Visualization Studio；LRO',
        url: 'https://science.nasa.gov/svs/cgi-moon-kit',
        terms: 'NASA 素材，须署名',
        changes: '由高程计算坡度',
      },
      {
        use: '彗星轨道根数',
        name: '国际天文学联合会小行星中心（MPC）',
        url: 'https://www.minorplanetcenter.net/iau/MPCORB.html',
        terms: '须署名',
      },
      {
        use: '空间站的轨道根数',
        name: 'CelesTrak，T.S. Kelso；美国太空军的公开目录',
        url: 'https://celestrak.org/NORAD/elements/',
        terms: '免费使用，两小时内不重复下载',
        changes: '亮度按标准星等估计',
      },
      {
        use: '流星雨参数',
        name: 'IMO 2027 Meteor Shower Calendar，国际流星组织',
        url: 'https://www.imo.net/files/meteor-shower/cal2027.pdf',
        terms: '事实数据，注明出处',
      },
    ],
  },
  {
    title: '现场条件',
    credits: [
      {
        use: '光污染',
        name: 'New World Atlas of Artificial Night Sky Brightness，Falchi 等 2016',
        url: 'https://doi.org/10.5880/GFZ.1.4.2016.001',
        terms: 'CC BY-NC 4.0，须同时引用论文',
        changes: '降到 2′ 网格',
        statement: 'Falchi et al. 2016, Science Advances, doi:10.1126/sciadv.1600377',
      },
      WEATHER_CREDIT,
      AURORA_CREDIT,
      SOLAR_FLUX_CREDIT,
    ],
  },
  {
    title: '地面',
    credits: [
      {
        use: '地形高程',
        name: '© Mapterhorn，汇集各国的开放高程数据',
        url: 'https://mapterhorn.com/attribution',
        terms: '各依原许可证，见链接中的清单',
        changes: '峰顶按 OpenStreetMap 的海拔抬高；城市中混入的楼高已去掉',
      },
      GROUND_IMAGERY_CREDIT,
      FOREST_CREDIT,
      ...CANOPY_CREDITS,
      BUILDING_CREDIT,
      MODEL_CREDIT,
      LANDMARK_CREDIT,
      SENTINEL_CREDIT,
      SNOW_DEPTH_CREDIT,
      TIDE_CREDIT,
      SWELL_CREDIT,
      {
        use: '山峰、水面、道路、桥梁与远处的高楼',
        name: '© OpenStreetMap 贡献者',
        url: 'https://www.openstreetmap.org/copyright',
        terms: 'ODbL 1.0',
        changes: '路宽、标线、桥面的高度与桥塔、缆索的外形为推算',
        statement: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
      },
    ],
  },
];
