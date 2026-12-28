# KeshikiEngine

[English](README.md) | [简体中文](README.zh-CN.md) | **日本語**

撮影地点・日時・カメラを与えると、そこから実際に見える景色を描画します。星空と天の川、日食と月食、大気と薄明、実際の地形と積雪、水面、森林、建物、道路と橋、天気、光害に対応しています。[HoshizoraMieru](https://github.com/Imanity/HoshizoraMieru) から分離したライブラリで、[Tamatamatori](https://github.com/Imanity/Tamatamatori) などの撮影計画アプリと共用しています。

有名なランドマークは、写真と測量データをもとに一つずつモデル化しています。[完成したランドマークの一覧](docs/landmark-gallery.md)では、実際の写真とレンダリングを並べて比較でき、Tamatamatori で同じ構図を開くリンクも付いています。

描画はすべてブラウザ上の WebGL2 で行い、バックエンドは不要です。天文・光学の計算（`keshiki-engine/core/*`）は Node でも利用できます。

このページ以外のドキュメントは中国語です。

## 使い方

Release に添付されたファイルを依存関係に追加し、Vite にプラグインを設定します。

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

const scene = createStore(() => initialScene({ name: '猫鼻梁', latitude, longitude })); // ラジアン
runScene(scene);
new SkyEngine(container, scene, singleCamera(scene, camera, aim), onLost);
```

完全な例は [demo/main.ts](demo/main.ts)、インターフェースと責務の範囲は[アーキテクチャ](docs/architecture.md#边界)を参照してください。アプリには、`keshiki-engine/data/credits` に登録された出典と、[ライセンス](#ライセンス)が求めるクレジットを必ず表示してください。

## 開発

Node 24 と pnpm が必要です。

```sh
pnpm install
pnpm dev
```

http://localhost:5173 を開くとデモページが表示されます。地点・日時・カメラは URL のパラメータで指定します。コマンドの一覧は [AGENTS.md](AGENTS.md#命令) にあります。

## ライセンス

ソースコードは公開していますが、**商用利用は禁止**です。コードは [PolyForm Noncommercial License 1.0.0](LICENSE) で提供し、[NOTICE](NOTICE) のクレジット条項を追加しています。

- **非商用利用のみ**：個人の制作、学習、研究、慈善団体・学校・公的機関での利用など、非商用の目的であれば、利用・改変・再配布ができます。販売、有料の製品やサービスへの組み込み、その他の商用利用はできません。
- **クレジットの表示**：配布時に `LICENSE` と `NOTICE` を添付して著作権表示を残し、アプリの「このアプリについて」などに次の表記を表示してください。

  > Powered by [KeshikiEngine](https://github.com/Imanity/KeshikiEngine), Copyright (C) 2026 Imanity, PolyForm Noncommercial 1.0.0

- **改変の明記**：改変版には、元の版と異なることを明記してください。

0.24.0 以前は MIT ライセンスで公開しており、それらの版の許諾は変わりません。以上は概要であり、正式な条件はライセンス本文に従います。

### データ

**データはコードのライセンスの対象外です。** それぞれ元のライセンスに従い、一部は非商用利用に限られます。

- `public/data/stars.bin` と `stars/`：[HYG](https://codeberg.org/astronexus/hyg) と [AT-HYG](https://codeberg.org/astronexus/athyg) から生成。CC BY-SA 4.0。
- `public/data/catalog.json`：HYG、[OpenNGC](https://github.com/mattiaverga/OpenNGC)、[Stellarium](https://github.com/Stellarium/stellarium) の中国星官データから生成し、日本語名は[ウィキデータ](https://www.wikidata.org)（CC0）によります。CC BY-SA 4.0。
- `public/data/constellations.json`：Stellarium の modern の星座線から生成。CC BY-SA 4.0。
- `public/data/dss-plate.jpg`、`dss-resolved.jpg`、`nebulae.jpg`：DSS の画像から生成。CC BY-NC-SA 4.0、**非商用利用のみ**。
- `public/data/h-alpha.jpg`：[NSNS DR0.2](https://www.simg.de/nebulae3/dr0_2)（CC BY-NC-SA 4.0）と [Finkbeiner 2003](https://faun.rc.fas.harvard.edu/dfink/skymaps/halpha/) の Hα マップから生成し、CDS の HiPS（後者は ODbL-1.0）経由で取得。**非商用利用のみ**、両者のクレジットが必要です。
- `public/data/showpieces/`：SDSS DR9 から生成し、CDS の HiPS（ODbL-1.0）経由で取得。SDSS のクレジットが必要です。
- `public/data/milky-way.jpg`、`moon-albedo.jpg`、`moon-slope.jpg`：NASA/GSFC Scientific Visualization Studio の素材から生成。クレジットが必要です。
- `public/data/light-pollution/`：Falchi ほか 2016 の [New World Atlas](https://doi.org/10.5880/GFZ.1.4.2016.001) から生成。CC BY-NC 4.0、**非商用利用のみ**。データセットと[論文](https://doi.org/10.1126/sciadv.1600377)の両方を引用してください。
- `landmarks/` と `public/data/landmarks/`：Tamatamatori と本リポジトリで制作し、CC BY 4.0 で提供。一部の岩と灯台には静岡県とニュージーランド土地情報局のデータ（いずれも CC BY 4.0）が含まれるため、あわせてクレジットが必要です。詳しくは[ランドマークモデル](docs/landmarks.md)を参照してください。
- 実行時に読み込む画像・地形・地表画像・建物・積雪・潮汐・天気の各サービスは[データソース](docs/data-sources.md)に記載しています。この中にも非商用利用に限られるものがあります。
