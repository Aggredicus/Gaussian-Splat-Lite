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
