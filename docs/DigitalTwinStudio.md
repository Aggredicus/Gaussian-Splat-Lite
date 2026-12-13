# Digital Twin Studio — Permaculture Terrain Explorer

## GitHub Pages deployment

The public demo must publish `site-dist`, not the source tree. In the fork's Settings → Pages, choose GitHub Actions as the publishing source. If Actions is disabled for the fork, enable workflows in its Actions tab first. The `Deploy GitHub Pages` workflow builds WASM and the Vite site with the repository's public base, runs studio regression tests, verifies built entry points and linked assets, and runs a mobile Chromium WebGL2 synthetic-property smoke test before upload. After a successful deployment, use the Pages root or `/studio/`. Do not report the site live until the deploy step succeeds. The workflow does not deploy the local reconstruction worker or upload private site data.

## Workspace navigation

The studio has six focused tools: Site, LiDAR, Capture, Design, Analysis and Objects. Open a tab to reveal its tools; hide the panel for a larger viewport. Orbit, Walk and Frame are always accessible. On mobile the panel becomes a bottom sheet, with a side panel in short landscape view. Use Explore sample property on the Site tab to begin. Startup errors are displayed with a reload option; append `?webgl` to the studio URL to explicitly choose the WebGL2 backend.

## Start

From this fork, install dependencies, build WASM and run the existing Vite development server:

```sh
npm ci
npm run build:wasm
npm run dev
```

Open the studio at http://localhost:8080/studio/. The existing viewer and converter remain unchanged apart from a navigation link. The Vite site build includes the studio.

## LiDAR-first acquisition

See [LiDAR acquisition](LidarAcquisition.md) for source quality, original classified point-cloud retrieval and the local Kent County subset tool. A derived ground grid and native-detail uncompressed classified LAS can now be imported, analyzed, and manually aligned with a Gaussian capture using matching landmarks. See the linked guide for limits.

## Workflow

1. Paste lead addresses, one per line. Select a reference address and open the map in a new tab. Save the existing site before starting a new one; changing the reference selector alone does not transfer its data.
2. Import a single-file PLY, SPZ, SOG or RAD Gaussian model. Adjust scale, height and orientation against a known measurement. The main viewer remains the preferred tool for streamed or split assets.
3. Add authorized drone photos or videos to the local capture queue. Preview captures or extract a video frame at the current playhead. Export the capture ZIP for offline reconstruction.
4. Orbit or switch to walk mode (drag to look, WASD or touch arrows). Walk uses the proposed terrain height where available; there is no captured-building collision detection.
5. Draw freehand on the proposed terrain with optional rotated square-grid snapping. Raise, lower or smooth the terrain using radius and strength. Mark problem areas or mask captured splats in spherical regions. Masks preserve the original source file. Use visibility switches and undo to compare alternatives.
6. Save a project ZIP containing the original model, capture files and versioned JSON layers. Reopen that archive in the studio. Export layers JSON, terrain OBJ and a screenshot independently. The ZIP has a 150 MiB raw asset limit for the prototype; large models should remain separate. Do not commit private customer captures or addresses to a public repository.

## What this version does not do

- No integrated image-to-splat training, automated geocoding, parcel lookup, public imagery download, LAZ decompression or streamed LiDAR import, background sync, automatic camera calibration, collision mesh extraction, or direct Gaussian geometry sculpting.
- The editable terrain defaults to 40 × 40 m, with square sizes from 10–200 m and 10–200 segments per side. It starts flat unless a metric ground grid is imported. It is a proposed design surface, not a surveyed representation of the property. Grid spacing and model scale are not measurements until calibrated.
- The original Gaussian capture is a visual observation layer, not a CAD mesh. SDF masks are non-destructive appearance edits. The OBJ contains only the proposed terrain. Freehand paths and problem markers live in the JSON.
- Capture ZIP does not itself produce a trained model. For a first offline pipeline, unpack the permitted photos/video and process them with COLMAP and Nerfstudio Splatfacto; export a Gaussian PLY and import it into the studio. See https://docs.nerf.studio/nerfology/methods/splat.html for requirements.
- Google Street View is reference-only; do not screenshot or reconstruct imagery in violation of Google terms. Prefer your own authorized captures and openly licensed geospatial data. See https://developers.google.com/maps/documentation/streetview/policies and https://www.usgs.gov/the-national-map-data-delivery/gis-data-download.

## Integration contract for 3D Terrain Analysis

The version-1 and version-2 manifests support a nominal local Y-up frame or an optional metric ground baseline with documented source frame, separate observed model metadata, terrain height samples, design strokes, problem markers, mask spheres, grid settings, visibility and camera pose. The ZIP maps media entries by index under captures/ and stores the original model at model. Version 2 adds variable dimensions, the optional original LAS at lidar.las, manual registration pairs and horizontal offsets. The local frame is projected east-up-south, not a surveyed ENU frame unless independently established. A later migration should add verified survey control, reconstruction provenance, per-asset versioning and tiled terrain. Do not silently interpret nominal coordinates as geodetic positions.

For a later GPU reconstruction service, expose a local-only job API that accepts authorized capture sets, streams camera-registration and optimization progress, publishes versioned splat checkpoints, and supports cancellation. Keep previous checkpoints and design layers stable when changing a capture; register all new models to the same surveyed frame before swapping. Treat incremental training and near-live feedback as performance targets, not implemented features.

## Manual acceptance checklist

- Open studio and existing viewer in WebGPU and WebGL2 fallback browsers.
- Import a known Gaussian fixture; frame, orient, scale, walk and orbit.
- Draw a freehand line and a snapped line; raise, lower, smooth and undo; place a marker and mask.
- Save and reopen a project with an image, a video, a model and edits. Verify source files, address, heights, strokes, masks, visibility and camera restore.
- Export capture ZIP, JSON, OBJ and PNG; inspect independently. Reject malformed/oversized archives.
- Repeat pointer and touch controls on a phone. Confirm no asset network upload.

## Semantic inventory

Load a classified SOG file, or click **Load classified demo** to use the bundled JunkShop fixture. Select **Inspect semantic ID** and tap the scene, or choose a known object/part from its metadata. A selected ID is highlighted. Assign a human-readable name, category, species/material, notes, hidden status and optional tint; apply, reset or undo. Object and part IDs have separate namespaces. Part IDs select every Gaussian with that ID; they are not intersected with object IDs. Hiding an object is a multiplicative opacity edit; tint does not restore opacity. The original capture remains unchanged and hidden Gaussians may still be picked by the renderer.

The project manifest has an optional `semanticRecords` array; older version-1 archives still reopen. Replacing a capture clears model-specific annotations and undo history to prevent reuse of incompatible IDs. Export the annotated inventory as CSV (not every unannotated object). The metadata menu is capped at 4,096 entries and editable records at 256. Selection by tapping remains available beyond the metadata list. Semantic annotations are not automatic recognition, geometry extraction, or direct object translation/scale. No automatic tree species or age is inferred.

Validation: run `node --test test/studio-semantic.test.js` for the pure annotation contract. In the browser, load the demo, select an object and part, tint a part, hide its object, toggle semantic edits off/on, undo, then save/reopen a ZIP. Confirm matching IDs and original model, and inspect CSV in a spreadsheet. Repeat on mobile.

## LiDAR ground layer

See [LiDAR acquisition](LidarAcquisition.md#import-a-lidar-derived-ground-surface-into-the-studio). Import into a fresh site; preserve the original baseline, sculpt the proposed surface, view estimated cut/fill and save both in the project archive. The terrain frame does not establish Gaussian capture alignment. The original 40 m tile remains the default and version-1 compatibility path. Version 2 handles larger/smaller grids, point clouds and horizontal capture offsets.
