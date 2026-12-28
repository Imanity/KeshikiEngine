# KeshikiEngine

**English** | [简体中文](README.zh-CN.md) | [日本語](README.ja.md)

Give it a place, a time and a camera, and it draws the real view from there: stars and the Milky Way, eclipses, the atmosphere and twilight, real terrain and snow cover, water, forests, buildings, roads and bridges, weather and light pollution. It was split out of [HoshizoraMieru](https://github.com/Imanity/HoshizoraMieru) and is shared with other photo-planning apps such as [Tamatamatori](https://github.com/Imanity/Tamatamatori).

Well-known landmarks are modelled one by one from photos and survey data. The [landmark gallery](docs/landmark-gallery.md) shows each finished one next to a real photo, with a link that opens the same view in Tamatamatori.

Everything is rendered in the browser with WebGL2, with no backend. The astronomy and optics (`keshiki-engine/core/*`) also run in Node.

Apart from this page, the documentation is in Chinese.

## Usage

Depend on the file attached to a release, and add the plugin to Vite:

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

const scene = createStore(() => initialScene({ name: 'Maobitou', latitude, longitude })); // radians
runScene(scene);
new SkyEngine(container, scene, singleCamera(scene, camera, aim), onLost);
```

See [demo/main.ts](demo/main.ts) for a complete example and [Architecture](docs/architecture.md#边界) for the interface and its boundaries. An app must show the sources registered in `keshiki-engine/data/credits`, and the attribution required by the [licence](#licence).

## Development

You need Node 24 and pnpm.

```sh
pnpm install
pnpm dev
```

Then open http://localhost:5173 for the demo page. The place, time and camera come from the URL parameters. All commands are listed in [AGENTS.md](AGENTS.md#命令).

## Licence

The source is public, but **commercial use is not permitted**. The code is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE), with the attribution terms in [NOTICE](NOTICE):

- **Noncommercial use only.** You may use, modify and redistribute it for noncommercial purposes, such as personal projects, study and research, and in charities, schools and public institutions. Selling it, building it into a paid product or service, or any other commercial use is not allowed.
- **Give credit.** Pass on `LICENSE` and `NOTICE` with every copy, keep the copyright notices, and show this in your app, for example on its About page:

  > Powered by [KeshikiEngine](https://github.com/Imanity/KeshikiEngine), Copyright (C) 2026 Imanity, PolyForm Noncommercial 1.0.0

- **Mark your changes.** A modified version must say that it differs from the original.

Version 0.24.0 and earlier were released under the MIT License, and those releases stay under it. This is a summary; the licence text is what counts.

### Data

**The code licence does not cover the data.** Each item keeps its original licence, and some allow non-commercial use only:

- `public/data/stars.bin` and `stars/` are generated from [HYG](https://codeberg.org/astronexus/hyg) and [AT-HYG](https://codeberg.org/astronexus/athyg), under CC BY-SA 4.0.
- `public/data/catalog.json` is generated from HYG, [OpenNGC](https://github.com/mattiaverga/OpenNGC) and the Chinese sky culture of [Stellarium](https://github.com/Stellarium/stellarium), with Japanese names from [Wikidata](https://www.wikidata.org) (CC0), under CC BY-SA 4.0.
- `public/data/constellations.json` is generated from Stellarium's modern constellation lines, under CC BY-SA 4.0.
- `public/data/dss-plate.jpg`, `dss-resolved.jpg` and `nebulae.jpg` are generated from DSS images, under CC BY-NC-SA 4.0: **non-commercial use only**.
- `public/data/h-alpha.jpg` is generated from the Hα maps of [NSNS DR0.2](https://www.simg.de/nebulae3/dr0_2) (CC BY-NC-SA 4.0) and [Finkbeiner 2003](https://faun.rc.fas.harvard.edu/dfink/skymaps/halpha/), obtained through the HiPS of CDS (ODbL-1.0 for the latter): **non-commercial use only**, crediting both.
- `public/data/showpieces/` is generated from SDSS DR9, obtained through the HiPS of CDS (ODbL-1.0). Credit SDSS.
- `public/data/milky-way.jpg`, `moon-albedo.jpg` and `moon-slope.jpg` are generated from material by the NASA/GSFC Scientific Visualization Studio. Credit is required.
- `public/data/light-pollution/` is generated from the [New World Atlas](https://doi.org/10.5880/GFZ.1.4.2016.001) of Falchi et al. 2016, under CC BY-NC 4.0: **non-commercial use only**, citing both the dataset and the [paper](https://doi.org/10.1126/sciadv.1600377).
- `landmarks/` and `public/data/landmarks/` were made for Tamatamatori and in this repository, and are offered under CC BY 4.0. Some of the rocks and lighthouses also contain data from Shizuoka Prefecture and Land Information New Zealand (also CC BY 4.0), which must be credited too. See [Landmark models](docs/landmarks.md).
- The imagery, terrain, ground imagery, building, snow, tide and weather services read at run time are listed in [Data sources](docs/data-sources.md). Some of these are also for non-commercial use only.
