import { Constellation } from 'astronomy-engine';
import { fromLonLat, normalize, RAD, toLonLat, type Vec3 } from '../math/vec3.ts';
import type { Translated } from './language.ts';

/** IAU 的 88 个星座。英文用学名；日文名见 https://eco.mtk.nao.ac.jp/koyomi/faq/constellations.html */
export const CONSTELLATIONS: Record<string, Translated> = {
  And: { zh: '仙女座', en: 'Andromeda', ja: 'アンドロメダ座' },
  Ant: { zh: '唧筒座', en: 'Antlia', ja: 'ポンプ座' },
  Aps: { zh: '天燕座', en: 'Apus', ja: 'ふうちょう座' },
  Aqr: { zh: '宝瓶座', en: 'Aquarius', ja: 'みずがめ座' },
  Aql: { zh: '天鹰座', en: 'Aquila', ja: 'わし座' },
  Ara: { zh: '天坛座', en: 'Ara', ja: 'さいだん座' },
  Ari: { zh: '白羊座', en: 'Aries', ja: 'おひつじ座' },
  Aur: { zh: '御夫座', en: 'Auriga', ja: 'ぎょしゃ座' },
  Boo: { zh: '牧夫座', en: 'Boötes', ja: 'うしかい座' },
  Cae: { zh: '雕具座', en: 'Caelum', ja: 'ちょうこくぐ座' },
  Cam: { zh: '鹿豹座', en: 'Camelopardalis', ja: 'きりん座' },
  Cnc: { zh: '巨蟹座', en: 'Cancer', ja: 'かに座' },
  CVn: { zh: '猎犬座', en: 'Canes Venatici', ja: 'りょうけん座' },
  CMa: { zh: '大犬座', en: 'Canis Major', ja: 'おおいぬ座' },
  CMi: { zh: '小犬座', en: 'Canis Minor', ja: 'こいぬ座' },
  Cap: { zh: '摩羯座', en: 'Capricornus', ja: 'やぎ座' },
  Car: { zh: '船底座', en: 'Carina', ja: 'りゅうこつ座' },
  Cas: { zh: '仙后座', en: 'Cassiopeia', ja: 'カシオペヤ座' },
  Cen: { zh: '半人马座', en: 'Centaurus', ja: 'ケンタウルス座' },
  Cep: { zh: '仙王座', en: 'Cepheus', ja: 'ケフェウス座' },
  Cet: { zh: '鲸鱼座', en: 'Cetus', ja: 'くじら座' },
  Cha: { zh: '蝘蜓座', en: 'Chamaeleon', ja: 'カメレオン座' },
  Cir: { zh: '圆规座', en: 'Circinus', ja: 'コンパス座' },
  Col: { zh: '天鸽座', en: 'Columba', ja: 'はと座' },
  Com: { zh: '后发座', en: 'Coma Berenices', ja: 'かみのけ座' },
  CrA: { zh: '南冕座', en: 'Corona Australis', ja: 'みなみのかんむり座' },
  CrB: { zh: '北冕座', en: 'Corona Borealis', ja: 'かんむり座' },
  Crv: { zh: '乌鸦座', en: 'Corvus', ja: 'からす座' },
  Crt: { zh: '巨爵座', en: 'Crater', ja: 'コップ座' },
  Cru: { zh: '南十字座', en: 'Crux', ja: 'みなみじゅうじ座' },
  Cyg: { zh: '天鹅座', en: 'Cygnus', ja: 'はくちょう座' },
  Del: { zh: '海豚座', en: 'Delphinus', ja: 'いるか座' },
  Dor: { zh: '剑鱼座', en: 'Dorado', ja: 'かじき座' },
  Dra: { zh: '天龙座', en: 'Draco', ja: 'りゅう座' },
  Equ: { zh: '小马座', en: 'Equuleus', ja: 'こうま座' },
  Eri: { zh: '波江座', en: 'Eridanus', ja: 'エリダヌス座' },
  For: { zh: '天炉座', en: 'Fornax', ja: 'ろ座' },
  Gem: { zh: '双子座', en: 'Gemini', ja: 'ふたご座' },
  Gru: { zh: '天鹤座', en: 'Grus', ja: 'つる座' },
  Her: { zh: '武仙座', en: 'Hercules', ja: 'ヘルクレス座' },
  Hor: { zh: '时钟座', en: 'Horologium', ja: 'とけい座' },
  Hya: { zh: '长蛇座', en: 'Hydra', ja: 'うみへび座' },
  Hyi: { zh: '水蛇座', en: 'Hydrus', ja: 'みずへび座' },
  Ind: { zh: '印第安座', en: 'Indus', ja: 'インディアン座' },
  Lac: { zh: '蝎虎座', en: 'Lacerta', ja: 'とかげ座' },
  Leo: { zh: '狮子座', en: 'Leo', ja: 'しし座' },
  LMi: { zh: '小狮座', en: 'Leo Minor', ja: 'こじし座' },
  Lep: { zh: '天兔座', en: 'Lepus', ja: 'うさぎ座' },
  Lib: { zh: '天秤座', en: 'Libra', ja: 'てんびん座' },
  Lup: { zh: '豺狼座', en: 'Lupus', ja: 'おおかみ座' },
  Lyn: { zh: '天猫座', en: 'Lynx', ja: 'やまねこ座' },
  Lyr: { zh: '天琴座', en: 'Lyra', ja: 'こと座' },
  Men: { zh: '山案座', en: 'Mensa', ja: 'テーブルさん座' },
  Mic: { zh: '显微镜座', en: 'Microscopium', ja: 'けんびきょう座' },
  Mon: { zh: '麒麟座', en: 'Monoceros', ja: 'いっかくじゅう座' },
  Mus: { zh: '苍蝇座', en: 'Musca', ja: 'はえ座' },
  Nor: { zh: '矩尺座', en: 'Norma', ja: 'じょうぎ座' },
  Oct: { zh: '南极座', en: 'Octans', ja: 'はちぶんぎ座' },
  Oph: { zh: '蛇夫座', en: 'Ophiuchus', ja: 'へびつかい座' },
  Ori: { zh: '猎户座', en: 'Orion', ja: 'オリオン座' },
  Pav: { zh: '孔雀座', en: 'Pavo', ja: 'くじゃく座' },
  Peg: { zh: '飞马座', en: 'Pegasus', ja: 'ペガスス座' },
  Per: { zh: '英仙座', en: 'Perseus', ja: 'ペルセウス座' },
  Phe: { zh: '凤凰座', en: 'Phoenix', ja: 'ほうおう座' },
  Pic: { zh: '绘架座', en: 'Pictor', ja: 'がか座' },
  Psc: { zh: '双鱼座', en: 'Pisces', ja: 'うお座' },
  PsA: { zh: '南鱼座', en: 'Piscis Austrinus', ja: 'みなみのうお座' },
  Pup: { zh: '船尾座', en: 'Puppis', ja: 'とも座' },
  Pyx: { zh: '罗盘座', en: 'Pyxis', ja: 'らしんばん座' },
  Ret: { zh: '网罟座', en: 'Reticulum', ja: 'レチクル座' },
  Sge: { zh: '天箭座', en: 'Sagitta', ja: 'や座' },
  Sgr: { zh: '人马座', en: 'Sagittarius', ja: 'いて座' },
  Sco: { zh: '天蝎座', en: 'Scorpius', ja: 'さそり座' },
  Scl: { zh: '玉夫座', en: 'Sculptor', ja: 'ちょうこくしつ座' },
  Sct: { zh: '盾牌座', en: 'Scutum', ja: 'たて座' },
  Ser: { zh: '巨蛇座', en: 'Serpens', ja: 'へび座' },
  Sex: { zh: '六分仪座', en: 'Sextans', ja: 'ろくぶんぎ座' },
  Tau: { zh: '金牛座', en: 'Taurus', ja: 'おうし座' },
  Tel: { zh: '望远镜座', en: 'Telescopium', ja: 'ぼうえんきょう座' },
  Tri: { zh: '三角座', en: 'Triangulum', ja: 'さんかく座' },
  TrA: { zh: '南三角座', en: 'Triangulum Australe', ja: 'みなみのさんかく座' },
  Tuc: { zh: '杜鹃座', en: 'Tucana', ja: 'きょしちょう座' },
  UMa: { zh: '大熊座', en: 'Ursa Major', ja: 'おおぐま座' },
  UMi: { zh: '小熊座', en: 'Ursa Minor', ja: 'こぐま座' },
  Vel: { zh: '船帆座', en: 'Vela', ja: 'ほ座' },
  Vir: { zh: '室女座', en: 'Virgo', ja: 'おとめ座' },
  Vol: { zh: '飞鱼座', en: 'Volans', ja: 'とびうお座' },
  Vul: { zh: '狐狸座', en: 'Vulpecula', ja: 'こぎつね座' },
};

/** J2000 方向所在的星座，按 IAU 边界 */
export function constellationAt(direction: Vec3) {
  const [ra, dec] = toLonLat(direction);
  return CONSTELLATIONS[Constellation(ra / RAD / 15, dec / RAD).symbol];
}

type RaDecDeg = [raDeg: number, decDeg: number];

/**
 * public/data/constellations.json 中的一行：星座的缩写、连线上恒星的合计星等、连线。
 * 由 tools/build-constellations.ts 生成。
 */
export type ConstellationRow = [id: string, magnitude: number, lines: RaDecDeg[][]];

export interface ConstellationFigure {
  names: Translated;
  magnitude: number;
  /** 名称的位置：各星的平均方向 */
  center: Vec3;
  lines: Vec3[][];
}

export function toFigure([id, magnitude, rows]: ConstellationRow): ConstellationFigure {
  const lines = rows.map((row) => row.map(([ra, dec]) => fromLonLat(ra * RAD, dec * RAD)));
  const stars = lines.flat();
  const sum = (axis: 0 | 1 | 2) => stars.reduce((total, star) => total + star[axis], 0);
  return {
    names: CONSTELLATIONS[id],
    magnitude,
    lines,
    center: normalize([sum(0), sum(1), sum(2)]),
  };
}
