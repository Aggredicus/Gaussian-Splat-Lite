<!-- Modified by contributors to the Aggredicus fork; original upstream attribution retained. See the repository history for changes. -->
<div align="center">

# Permaculture Terrain Explorer

[![Upstream npm version](https://img.shields.io/npm/v/gaussian-splat-lite)](https://www.npmjs.com/package/gaussian-splat-lite)
[![Upstream CI](https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/actions/workflows/ci.yml/badge.svg)](https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

**Explore, analyze and design regenerative landscapes in 3D.**

Built on the original Gaussian Splat Lite high-performance 3D Gaussian Splatting (3DGS) renderer for **Three.js** with **WebGPU**/**WebGL2**. Supports PLY, SPZ, SOG, and RAD files, with streaming LOD for RAD, SOG, and LCC2 scenes.

<div align="center">

**[Demo (publication pending)](https://aggredicus.github.io/Permaculture-Terrain-Explorer/) · [Design Studio](https://aggredicus.github.io/Permaculture-Terrain-Explorer/studio/) · [Walk & Fly](https://aggredicus.github.io/Permaculture-Terrain-Explorer/explorer/)**

[Large Scenes Converter (upstream)](https://gaussian-splat-lite.vercel.app/converter/)

</div>

<p align="center">Permaculture Terrain Explorer is an independent fork project. Original Gaussian Splat Lite renderer by William Liu and upstream contributors.</p>

</div>

## Digital Twin Studio — landscape design workspace

Run `npm run dev` after building WASM and open `/studio/` to explore an experimental local-first site editor. See [Digital Twin Studio](docs/DigitalTwinStudio.md) for supported workflows and limitations. The primary demo link above points to the renamed project’s GitHub Pages root. Publication at the new address is pending successful deployment and rights clearance. Pages requires the compiled Vite/WASM site; set Settings → Pages → Source to GitHub Actions and use the `Deploy GitHub Pages` workflow. See the [deployment guide](docs/DigitalTwinStudio.md#github-pages-deployment). The [upstream demo](https://gaussian-splat-lite.vercel.app/examples/#basic-viewer) remains available separately and does not include this fork extension.

The studio combines classified Gaussian captures, local classified LAS point clouds, editable LiDAR-derived terrain, contours and drainage screening, estimated cut/fill, and manual landmark alignment. Start with **Explore sample property** to explore without downloading any survey. For real sites, see the [LiDAR acquisition and local preparation guide](docs/LidarAcquisition.md) and [regional/national source catalog](lidar/sources.json). Synthetic mobile browser and user WebGPU acceptance have succeeded; real-property PDAL, alignment and archive acceptance remain required.


## Development roadmap

**Mission:** Permaculture Terrain Explorer is a local-first, evidence-driven spatial design platform for Permaculture Works and other landscape practitioners. Our goal is to combine the best available lawful elevation and imagery sources with first-person exploration, geographically registered captures, landscape design and reusable project knowledge.

**Status baseline — December 13, 2026.** This roadmap covers the Aggredicus fork, not the upstream renderer's release plan. The [live Pages deployment](https://github.com/Aggredicus/Permaculture-Terrain-Explorer/actions/runs/49086769387) passed native studio tests, production route/asset checks, the mobile Chromium smoke test and publication. The [separate package-release CI](https://github.com/Aggredicus/Permaculture-Terrain-Explorer/actions/runs/49086769383) still has failing Node release-check jobs; Rust jobs passed. User acceptance on Android demonstrated the Studio in WebGPU, and the user reported successful URL loading of the classified Gaussian example. These results establish a working prototype, not survey accuracy or production readiness.

### Achieved objectives

Legend: **[x]** = implemented and merged at the stated scope; **[ ]** = outstanding work or acceptance criterion. The evidence column distinguishes real user testing, automated fixtures and implementation-only work.

| Objective | Status | Evidence / remaining boundary |
| --- | --- | --- |
| Gaussian viewer with local files and remote model URLs | [x] | User successfully loaded the classified SOG scene by URL. |
| Semantic object and part IDs | [x] | User observed classified IDs; annotation, tint, hide and CSV export are implemented. Full edit/export round-trip still needs acceptance. Not automatic recognition. |
| Local-first Digital Twin Studio | [x] | Responsive six-workspace UI, orbit/walk navigation and viewport rendered on the user's phone. |
| Landscape design and sculpting | [x] | User screenshots show freehand paths, markers and modified terrain. Rotatable grid, snapping and undo are implemented; not direct Gaussian geometry deformation. |
| LiDAR source registry and acquisition utilities | [x] | [23 discovery sources](lidar/sources.json), Kent County subset and local PDAL preparation commands documented. Actual property acquisition remains outstanding. |
| Classified point clouds and metric ground baseline | [x] | Synthetic LAS rendered on mobile; native-detail uncompressed LAS import and separate original/proposed terrain implemented. Real survey import and alignment remain to be validated. |
| Adjustable property terrain and earthworks | [x] | 10–200 m square grids, cut/fill and reset implemented; known-volume regression fixtures passed. Real quantities remain unverified. |
| Terrain analysis | [x] | Mobile screenshots show contours, slope and contributing-area heatmaps and drainage tracing. D8/catchment logic tested against synthetic fixtures; not a rainfall or flood simulation. |
| Manual Gaussian-to-LiDAR alignment | [x] | Paired-landmark scale/yaw/XYZ fit and residual reporting tested mathematically. Independent real-world checkpoints still required. |
| Local project and layer export | [x] | Versioned project ZIP, JSON, LAS, OBJ, screenshot and capture export implemented. End-to-end save/reopen and large-file acceptance pending. |
| Terrain Explorer | [x] | [Explorer](https://aggredicus.github.io/Permaculture-Terrain-Explorer/explorer/) deployed after mobile browser smoke test, with dual-stick walk/drone controls, synthetic terrain, DEM loader, local ground-grid and authorized aerial-texture import. Actual remote DEM and physical-device multitouch acceptance pending. |
| Automated Pages delivery | [x] | Compiled WASM/Vite artifact, seven route checks and mobile Chromium smoke gate passed. Full package-release CI is not yet green. |

### Remaining roadmap — priority and exit criteria

The following priorities are proposed sequencing, not delivery dates. Preserve existing capabilities while moving from synthetic fixtures to verified real data. P0 is the current project-management focus; later phases can overlap only when their prerequisites are satisfied.

| Priority / workstream | Outstanding objectives | Exit criteria |
| --- | --- | --- |
| **P0 — Real property pilot** | [ ] Select one authorized Grand Rapids-area site or public test area; verify best published LiDAR/DEM and aerial imagery, source rights, acquisition date, CRS, vertical datum and units. Run the actual PDAL workflow. Validate remote DEM, texture placement, phone dual-stick navigation, LAS/ground import, terrain analysis and archive round-trip. | One reproducible, geographically registered property with source manifest, original and proposed layers, independent checkpoints and documented mobile acceptance. |
| **P0 — Reliability and CI/CD** | [ ] Diagnose and resolve full Node release-check failures without weakening tests. Add real-data or redistributable fixtures, mobile input and archive tests, failure recovery, performance budgets and reproducible deployment checks. | Pages and full release CI green; repeatable acceptance report pinned to a commit; no silent loss of original data. |
| **P0 — Licensing and commercial readiness** | [ ] Complete the [licensing compliance register](docs/LicensingCompliance.md): modification notices, distributed license texts, dependency/SBOM audit, format and asset clearance, geographic attribution, private client handling and appropriate commercial hosting. | Documented rights and attribution review for the actual release artifact; unresolved restricted components or data excluded or affected release withheld; compliance checks integrated with CI. |
| **P1 — Seamless geographic exploration** | [ ] Address/parcel selection, automatically rank published surveys by coverage, quality, density, accuracy and date; cache property crops; add verified 1 m DEM and licensed orthophoto acquisition, tiled terrain/point-cloud streaming, larger irregular property boundaries and a common Explorer/Studio coordinate frame. | Walk or fly from neighborhood scale into the selected property and open its design workspace without losing registration; source credits remain visible. |
| **P1 — Git-backed spatial projects** | [ ] Searchable library with presaved asset URLs, versioned manifests, immutable content hashes, revisions and restore; authenticated GitHub project save through a narrowly scoped service, private client storage and large-asset handling. | Reopen a project by stable revision, compare revisions and restore a prior design; no credentials or private captures in public Pages/Git. |
| **P2 — Reconstruction and scene editing** | [ ] Connect and validate the existing experimental loopback reconstruction worker with authorized ground/drone captures, COLMAP and Splatfacto; expose progress, cancellation and versioned checkpoints; register updates while retaining design geometry. Add above-ground collision and object geometry editing, not just SDF appearance masks. | Reconstruct an actual permitted capture set on supported GPU hardware, inspect alignment residuals and independent checkpoints, switch model versions without moving proposed landscape layers. Live incremental optimization is a later performance target. |
| **P2 — Landscape engineering and ecology** | [ ] Improve terrain hydrology with flat/depression handling, off-site catchments, rainfall/infiltration inputs and validation; add measurements, vegetation/shade analysis, reusable plant and earthwork designs, and design comparison. | Documented error bounds and test datasets; distinguish measured observations, modeled outcomes and proposed designs. No unsupported construction or flood claims. |
| **P3 — Living ontology and continuous knowledge integration** | [ ] Stable semantic classes and relationships, evidence/confidence/provenance, cross-project corrections, reviewed rule proposals, benchmark fixtures and regression tests derived from approved observations. | A corrected classification or measured design outcome produces a versioned, reviewable knowledge/test proposal; CI evaluates it without silently learning from private client data. |
| **P3 — Integration and expansion** | [ ] Exchange versioned layers with 3D Terrain Analysis, and expand beyond Kent County using the existing registry. | Verified interchange round-trip, stable coordinate/asset contracts, repeatable acquisition and acceptance for an additional region. |

### Current sprint backlog

- [ ] Remediate existing public distribution licensing gaps promptly and complete the [commercial readiness checklist](docs/LicensingCompliance.md#6-initial-audit-and-remediation-register).

- [ ] Acquire and prepare one real test property's highest suitable **published** native LiDAR, retaining original metadata. Check Kent County QL1 release status before preferring it over the documented QL2 baseline.
- [ ] Import that property's terrain and classified points; verify extent, orientation, elevation, alignment and original/proposed separation.
- [ ] Test Explorer's live open DEM, licensed aerial texture, two physical touch sticks and walking/drone transitions; record screenshots and device/backend.
- [ ] Complete save/reopen, layer export and real alignment checkpoints; record cut/fill and drainage results as estimates with provenance.
- [ ] Restore full release CI and add a reusable, legally redistributable acceptance fixture; preserve the successful Pages browser gate.

### Continuous delivery and learning contract

1. Work in focused review branches and keep regression tests, data provenance and schema compatibility alongside changes.
2. Promote only compiled, tested artifacts; retain the last successful deployment when a quality gate fails. Require explicit approval for risky changes or publication of real client data.
3. Record the commit, fixture/source version, device and renderer, observed results, outstanding defects and relevant evidence for each acceptance run.
4. Keep original captures and measurements immutable. Store private client assets separately from the public software, using authorized references, access controls and checksums.
5. Feed reviewed, permissioned observations into the ontology as proposed knowledge changes and regression tests. Do not equate an unverified prediction or a synthetic fixture with real-world evidence.

See [Studio guide](docs/DigitalTwinStudio.md), [LiDAR preparation](docs/LidarAcquisition.md), [Explorer guide](docs/TerrainExplorer.md) and [Contributing](CONTRIBUTING.md) for detailed workflow and acceptance instructions.


## Features

| Focus | What you get |
| --- | --- |
| **WebGPU / WebGL2** | Use the same Three.js scene API with either renderer |
| **Large-scene streaming** | Load RAD, SOG, and LCC2 detail as the camera moves, with smooth transitions |
| **RAD / SOG conversion** | Convert PLY or SPZ files to streamable RAD or SOG with levels of detail in the browser or from the command line |
| **Stochastic rendering** | Optional transparency mode, with an experimental neural denoiser to smooth it |
| **Offscreen capture** | Render Splats to images, cube maps, and environment maps for reflections |
| **SDF edits** | Recolor or hide parts of a model without moving Splats |
| **Data and precision** | Load URLs, files, or bytes; place local models in large GIS/ECEF scenes |

## Installation

```sh
npm install gaussian-splat-lite three
```

Requires Three.js `>=0.187.0`.

## Quick start

The following SDK examples use the existing upstream package name; the landscape application is Permaculture Terrain Explorer.

`SplatMesh` is a scene object. Add one `GaussianSplatRenderer` to display all visible Splat models in the scene.

### WebGPU

```js
import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";
import { GaussianSplatRenderer, SplatMesh } from "gaussian-splat-lite";

const renderer = new WebGPURenderer({ antialias: false });
await renderer.init(); // Initialize before constructing GaussianSplatRenderer.
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  60, window.innerWidth / window.innerHeight, 0.1, 1000,
);
camera.position.set(0, 0, 3);

const splatRenderer = new GaussianSplatRenderer({
  renderer,
});
scene.add(splatRenderer);

const splat = new SplatMesh({ url: "/assets/scene.spz" });
scene.add(splat);
await splat.initialized;

renderer.setAnimationLoop(() => renderer.render(scene, camera));
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
```

### WebGL2

`WebGPURenderer` automatically falls back to its WebGL2 backend when WebGPU is unavailable. To choose WebGL2 explicitly:

```js
const renderer = new WebGPURenderer({ antialias: false, forceWebGL: true });
await renderer.init();
```

For the classic WebGL renderer, replace the WebGPU renderer creation and initialization with:

```js
const renderer = new THREE.WebGLRenderer({ antialias: false });
```

Keep the rest of the example unchanged.

## Stochastic rendering

Sorted alpha blending is the default. To enable stochastic rendering:

```js
splatRenderer.stochastic = true;
```

This mode produces visible noise. Smooth it with the [experimental neural denoiser](docs/NeuralDenoiseNode.md), which supports WebGPU and WebGL2, including WebXR. See [Stochastic rendering](docs/StochasticRendering.md) for setup and requirements.

## Streaming large scenes

Use `RadStreamScheduler` for RAD scenes with levels of detail (LOD), `SogStreamScheduler` for SOG `lod-meta.json` scenes, or `Lcc2StreamScheduler` for `.lcc2` scenes. All three load detail as the camera moves and work on WebGPU and WebGL2.

All three schedulers start empty. Add inputs with `addSource()` and remove them by their stable source ID with `removeSource(id)`. The addition promise waits for metadata, not rendered data.

For RAD, replace the `SplatMesh` loading and animation loop in the quick start with:

```js
import { RadStreamScheduler } from "gaussian-splat-lite";

const streaming = new RadStreamScheduler({
  splatBudget: 3_000_000,
  fadeDurationMs: 200, // Smooth LOD transitions (default).
});
scene.add(streaming.group);
streaming.setCamera(camera);
streaming.setResolutionFromRenderer(camera, renderer); // CSS pixels; again after resizing.
const sourceId = await streaming.addSource({ url: "/assets/scene.rad" });

renderer.setAnimationLoop(() => {
  streaming.update();
  renderer.render(scene, camera);
});

// The update loop must be running before awaiting the first visible data.
await streaming.firstRenderable;

// When removing the model:
// streaming.dispose();
// streaming.group.removeFromParent();
```

For streamed SOG, create an empty scheduler and add each input with `addSource()`. Its promise waits for that input's metadata. Register the camera and update before rendering each frame; SOG detail follows distance, so it needs no resolution:

```js
import { SogStreamScheduler } from "gaussian-splat-lite";

const streaming = new SogStreamScheduler({
  splatBudget: 3_000_000,
  fadeDurationMs: 200, // Smooth LOD transitions (default).
});
scene.add(streaming.group);
streaming.setCamera(camera);
const sourceId = await streaming.addSource({
  url: "/assets/scene/lod-meta.json",
});

renderer.setAnimationLoop(() => {
  streaming.update();
  renderer.render(scene, camera);
});
await streaming.firstRenderable;

// Remove one input without rebuilding the scheduler:
// streaming.removeSource(sourceId);
```

For LCC2, use `Lcc2StreamScheduler` and a `.lcc2` index URL with the same camera and update loop as SOG:

```js
import { Lcc2StreamScheduler } from "gaussian-splat-lite";

const streaming = new Lcc2StreamScheduler({ splatBudget: 3_000_000 });
scene.add(streaming.group);
streaming.setCamera(camera);
const sourceId = await streaming.addSource({ url: "/assets/scene/meta.lcc2" });
```

Keep the index and its companion files together. See [LCC2 streaming](docs/Lcc2StreamScheduler.md) for options, multiple inputs, and supported scene data.

## Documentation

**Rendering**

- [GaussianSplatRenderer](docs/GaussianSplatRenderer.md) — Rendering options, sorting, and on-demand rendering.
- [Stochastic rendering](docs/StochasticRendering.md) — The optional transparency mode and how to smooth its noise.
- [Neural denoising (Experimental)](docs/NeuralDenoiseNode.md) — Neural denoising on WebGPU and WebGL2, including per-eye WebXR rendering with `NeuralDenoiseXR`.
- [SplatCapture](docs/SplatCapture.md) — Offscreen images, pixel readback, cube maps, and environment maps.

**Models**

- [SplatMesh](docs/SplatMesh.md) — Loading, transforms, animation, and picking.
- [SplatLoader](docs/SplatLoader.md) — Three.js-style loading, progress, cancellation, and split files.
- [SplatFileType](docs/SplatFileType.md) — PLY, SPZ, SOG, and RAD formats.
- [postDecode](docs/PostDecode.md) — Change Splats while a model loads.
- [SplatEdit](docs/SplatEdit.md) — Recolor, fade, or hide parts of a model.
- [SplatEditBlind](docs/SplatEditBlind.md) — Select SOG v3 Blind fields to recolor, fade, or hide Gaussians.
- [Splats](docs/Splats.md) — Read a loaded model's data.

**RAD and SOG conversion**

- [Building RAD files](docs/BuildRad.md) — Convert models to streamable RAD with quality LOD. [Browser API example](docs/BuildRad.md#browser-api).
- [Building SOG files](docs/BuildSog.md) — Convert PLY or SPZ to streamed SOG v3 with LOD and SH4. [Browser API example](docs/BuildSog.md#browser-api).

**Large Scene streaming**

- [RadStreamScheduler](docs/RadStreamScheduler.md) — Large RAD scenes with adaptive detail.
- [SogStreamScheduler](docs/SogStreamScheduler.md) — Large SOG scenes with adaptive detail.
- [Lcc2StreamScheduler](docs/Lcc2StreamScheduler.md) — LCC2 scenes with adaptive detail.

## Development

Requires Node.js 22.12 or later, Rust via `rustup`, and the `wasm32-unknown-unknown` target. `build:wasm` installs `wasm-pack` through Cargo if needed.

```sh
npm ci
npm run build:wasm
npm run dev
```

See [Contributing](CONTRIBUTING.md#validation) for validation commands. `npm run build` emits ESM, CommonJS, declarations, and source maps in `dist/`.

## Acknowledgements

The upstream Gaussian Splat Lite renderer uses [Spark](https://github.com/sparkjsdev/spark) and [SuperSplat](https://github.com/playcanvas/supersplat) as reference implementations.

## License

The fork is preparing a more complete public distribution with local license copies, a dedicated credits page and recorded release-rights review. Existing demo-model rights, LCC2 conditions and the complete bundled dependency audit are unresolved; do not interpret availability of an earlier demo as clearance for a new public or commercial release. The candidate release gate intentionally withholds publication until reviewed dispositions are recorded.

Licensed under [Apache 2.0](LICENSE). See [NOTICE](NOTICE) and [third-party licenses](THIRD_PARTY_LICENSES.md) for attribution.

**[Licensing, attribution and data-use policy](docs/LicensingCompliance.md)** — mandatory contributor review, source and distribution notices, asset provenance, separate format terms, and commercial-release safeguards. Commercial use of the Apache-licensed code is permitted subject to its terms; this is not blanket clearance for all bundled assets, formats or current deployments. The initial compliance register remains open, including LCC2 and inherited demonstration asset rights. See the P0 roadmap before commercial distribution.

### First-person Explorer

[Walk or fly through terrain](https://aggredicus.github.io/Permaculture-Terrain-Explorer/explorer/) using two touch sticks, regional open DEMs or verified local Studio ground grids. See the [Explorer guide](docs/TerrainExplorer.md) for controls, data attribution, imagery rights and limitations. The Explorer is included in the successful Pages deployment; see the roadmap above for outstanding real-data acceptance.
