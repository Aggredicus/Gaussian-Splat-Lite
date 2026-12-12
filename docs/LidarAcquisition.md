# LiDAR-first property acquisition

## Verified Kent County baseline (2026-12-12)

- USGS FY25 selected Kent County for a 879 square mile QL1 acquisition. Selection is not evidence of public release. Check the live WESM product publication fields and actual coverage before choosing a newer project.
- The verified public baseline is USGS_LPC_MI_31Co_Kent_2016_LAS_2019, acquired 2017-11-27 through 2018-05-02, published 2019-02-08, QL2. OpenTopography reports 8,357,257,040 points, 2,388 square km and 3.50 points/square m; that is return density, not first-return pulse density.
- For highest fidelity prefer the original classified LAS/LAZ and its original CRS/vertical datum, source DEM, project metadata, accuracy report and survey control. The public EPT endpoint is a convenient secondary crop source, not a replacement for original deliverables.
- No actual LiDAR tiles were downloaded in this development session.

## Official access

- USGS publication status: https://www.usgs.gov/3d-elevation-program/3dep-spatial-metadata
- WESM GeoPackage (spatial intersection): use the official link on that page.
- WESM CSV (non-spatial inspection): https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/metadata/WESM.csv
- USGS LidarExplorer: https://www.usgs.gov/tools/lidarexplorer
- Existing Kent project metadata: https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/USGS_LPC_MI_31Co_Kent_2016_LAS_2019/metadata/
- NOAA public index: https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/laz/index.html
- Public EPT metadata: https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_MI_31Co_Kent_2016_LAS_2019/ept.json
- QL1 selection: https://www.usgs.gov/3d-national-topography-model/fy25-3dep-data-collaboration-announcement-dca-selected-projects
- Baseline statistics: https://portal.opentopography.org/usgsDataset?dsid=USGS_LPC_MI_31Co_Kent_2016_LAS_2019

## Local property subset

Install PDAL with EPT and LASzip support using your workstation's package manager. From this fork, run the following with a new private directory outside the Git repository. Replace the illustrative downtown bounding box with the intended property plus a modest buffer.

```sh
node lidar/kent-subset.js -85.670,42.960,-85.669,42.961 "$HOME/lidar-site-001"
```

This creates a PDAL pipeline and provenance manifest without downloading. Inspect the plan, then execute `pdal pipeline "$HOME/lidar-site-001/pdal.json"` or supply `--download` on the initial command with a fresh directory. Verify point count, coverage and classification with PDAL info. No resolution limit is requested, and no classification filter is applied. The EPT uses EPSG:3857; its metadata does not explicitly establish a vertical datum. Do not use the projected distances as local ground distances or mix its Z coordinates with other heights until the native survey CRS, units and vertical datum are verified. The script restricts requests to small bounding boxes inside the conforming extent; that does not guarantee actual point coverage.

## Quality selection and integration

For each buffered property polygon, intersect it with the current WESM GeoPackage in QGIS. Require a published point cloud, examine status and variance, and check full coverage. Prioritize higher verified quality level, then density, acquisition date, vertical accuracy and relevance. Retain overlapping epochs for change detection. If QL1 is unpublished, use the verified QL2 baseline without claiming the site is current.

Keep original files immutable and private site projects outside Git. For the studio integration, import a separately derived ground surface (class 2 where appropriate), above-ground returns and classification attributes. Preserve source point IDs/metadata and voids. Use a metric local frame derived from a verified CRS and vertical datum; keep observed terrain separate from design sculpting. Register future Gaussian reconstructions against common control points rather than swapping unregistered models into existing design layers.

The county survey cannot resolve all small garden features, vertical walls, occluded areas or recent landscape changes. On-site RTK/total station or registered terrestrial/drone LiDAR can refine the baseline where needed.

## Reconstruction worker status

The separate experimental reconstruction/worker.py is committed as groundwork from the preceding sprint. It is not connected to the browser or validated with actual CUDA training; LiDAR acquisition and coordinate registration take priority. Do not expose it beyond loopback.

## Expansion catalog

See [machine-readable source registry](../lidar/sources.json) for Michigan, neighboring Great Lakes states, nationwide US discovery and Canadian/international sources. Use WESM and USIEI to identify intersecting surveys in any US county, then verify published products and local portals for newer or denser captures. Do not equate a portal's statewide remit with full point-cloud coverage. The catalog records discovery URLs, not automated connectors or verified parcel downloads. Preserve the source metadata fields in the registry alongside each acquisition. Review access terms and fees before downloading or commercial reuse.

## Import a LiDAR-derived ground surface into the studio

The default tile is 40 × 40 m (81 × 81 samples, 0.5 m spacing); supported square tiles are 10–200 m, with 10–200 segments per side. Retain original LAS/LAZ returns and metadata outside Git. Use PDAL or QGIS to export the buffered region to CSV with X,Y,Z,Classification, after verifying source CRS and vertical units and converting to an appropriate metric projected CRS. For example, EPSG:26916 may be suitable near Grand Rapids, but verify the actual source and its vertical datum; this example does not establish a transformation or datum. Do not simply relabel the web-Mercator EPT subset. Use original native survey data where possible.

```sh
pdal translate metric-buffered.laz ground-input.csv writers.text --writers.text.order="X,Y,Z,Classification" --writers.text.keep_unspecified=false
node lidar/ground-grid.js ground-input.csv ground-grid.json EAST NORTH ELEVATION EPSG:26916 NAVD88 YOUR_VERIFIED_SOURCE_ID 2
```

Replace EAST, NORTH and ELEVATION with numeric tile-center projected coordinates and reference elevation, and provide the documented CRS, vertical datum and source identifier. The CSV adapter assumes coordinates are already metric; it does not independently certify CRS or units. The IDW interpolator accepts class-2 ground returns only and rejects a tile if any sample lacks a ground return within the search radius (default 2 m, max 5 m). The raster remains interpolated, not a survey or a full-resolution point-cloud viewer. Inspect coverage and the original returns for critical features.

Start a new empty site in Digital Twin Studio and use Import ground grid JSON. The observed baseline is immutable, separately exportable, and stored with the proposed terrain and source frame in the project ZIP. Toggle the ground wireframe to compare, sculpt the proposal, view approximate cut/fill and reset the proposed surface. A loaded Gaussian model must be independently registered to this metric frame. The studio offers a manual landmark-based upright similarity fit; fully automatic registration is not implemented. Old projects without ground data still use nominal coordinates.

Cut/fill integrates the linear triangular heightfield with vertex-lumped quadrature: signed net volume is exact for that interpolated surface; separate positive and negative volumes approximate mixed-sign triangles. It excludes compaction, swell, survey uncertainty and materials. Do not use it as a construction quantity certification.

Run node --test test/studio-ground-grid.test.js for regression tests. GPU/ZIP manual acceptance: import a known grid, verify north-south orientation, sculpt, undo, reset, toggle original, export and reopen ZIP, and confirm baseline unchanged. Import a malformed or uncovered tile and confirm rejection. No real PDAL acquisition or GPU runtime was exercised in this sprint.

## One-command local preparation

After verifying the source LAS/LAZ horizontal CRS, vertical datum and metric units, use the following example with your own numeric center, reference elevation, and source metadata. The output parent directory must already exist; the new site directory must not exist and must be outside Git.

```sh
node lidar/prepare-site.js metric-source.laz "$HOME/private-site-001" EAST NORTH ELEVATION EPSG:26916 NAVD88 YOUR_VERIFIED_SOURCE_ID 80 160 2 --metric-confirmed --plan-only
```

Remove `--plan-only` and use a new output directory to execute. PDAL crops a buffered square at native detail (all classifications), writes uncompressed points.las with extra dimensions, and exports ground-class samples to CSV for interpolation. The original file remains unchanged. The program verifies browser LAS limits and records point counts, class histogram, SHA-256 hashes and status in preparation.json. Keep that metadata and original source files. A PDAL re-encoded subset is not byte-identical to the original archive. No CRS conversion is performed by this command. The user-supplied metric attestation does not substitute for checking source metadata or survey controls.

## Viewing native-detail classified points

Import ground-grid.json in a fresh site first, then verify that points.las is in exactly the same projected metric CRS, vertical datum and units. Check the confirmation box and import the LAS. The parser supports uncompressed LAS 1.0–1.4 point formats 0–10 (minimum record lengths checked), legacy and extended class values, and retains all point records in the imported file up to 2,000,000 points and 150 MiB. It renders XYZ in local float32 coordinates and colors by classification, with an individual-class filter and point picking. The original imported LAS bytes can be exported unchanged and are included in the version-2 project ZIP; the combined ZIP raw-asset limit remains 150 MiB. LAS VLR/EVLR CRS metadata, RGB, intensity, return flags, LAZ decompression and streaming are not interpreted in the viewer. Preserve original LAZ separately. Use smaller native-detail subsets when the cap is exceeded.

## Terrain analysis and drainage

The studio computes slope in degrees by finite differences, contour segments on the actual triangle mesh, steepest downhill D8 receivers, accumulated contributing area and local terminals. Select original or proposed ground, calculate, and choose an overlay. In catchment mode, tap the visible selected terrain to see upstream contributing samples and the downstream path. Export the derived analysis JSON, including the selected catchment. Editing terrain invalidates the derived overlay; recalculate before export. The signed net earthworks volume is exact for the interpolated triangles; separate cut/fill values remain approximate for mixed-sign triangles.

These are local, static screening calculations. No flat resolution, depression breaching/filling, off-tile catchments, hydraulic capacity, soil infiltration, rainfall, subsurface drainage or flood inundation are modeled. Boundary terminals are not verified outlets; interior terminals may be flat samples, artifacts or true depressions. Use surveyed data and appropriate hydrologic methods for construction decisions.

## Manual alignment with Gaussian capture

Load both the verified metric ground/LAS and a Gaussian model. Select the source up-axis, orbit to recognizable stable features and pick a capture landmark, then its matching LAS return. Record at least three widely spaced noncollinear pairs (up to 32), preferably more. Fit alignment solves yaw and uniform scale from horizontal least squares plus centroid translation in XYZ. It reports 3D RMS and maximum fit residual before application. This is not a general six-degree rotation, ICP, or accuracy certification; use independent checkpoints and inspect vertical errors. Replacing either source clears the control pairs. Existing design geometry and world-space masks stay fixed during a capture alignment. Pair coordinates and the resulting model transform persist in the project archive.

## No-download demonstration and acceptance

From a fresh site with no address or captures, choose Load synthetic LiDAR test site. It generates a sloping synthetic ground surface with a depression, vegetation and a building-class point patch, plus matching binary LAS in a local synthetic frame. The manifest explicitly marks this frame as not georeferenced. It is a software fixture, not real survey data.

Test the complete workflow with this fixture before using actual property data: toggle class 2/5/6, inspect a point, compare slope and contours, pick a catchment, sculpt and recalculate, export ground/LAS/analysis and save/reopen a ZIP. Then repeat with verified real LiDAR and capture landmarks. Test WebGPU and fallback, mobile and large local files. Run `node --test test/studio-ground-grid.test.js test/studio-lidar-advanced.test.js test/studio-semantic.test.js`. This development environment has not executed PDAL, native Node test runner, full build, GPU or browser ZIP round-trip.
