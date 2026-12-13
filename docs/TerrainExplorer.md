# First-person Explorer — Permaculture Terrain Explorer

Open `/explorer/` from the deployed site's home or Studio. This standalone WebGL2 workspace uses a first-person camera and independent pointer-captured left (movement) and right (look) touch sticks. Walk follows the triangulated terrain at 1.65 m clearance; Drone flies horizontally at 12 m/s and follows terrain at adjustable 2–150 m clearance. Hold the up/down controls to adjust height. WASD, arrow keys and Q/E also work. Recenter restores the local center and north heading. Input resets on blur or pointer cancellation; movement is bounded to the loaded square. No real flight control, physical obstacle collision, or route guidance.

## Data and rights

- Synthetic terrain loads immediately and is explicitly labeled fictional.
- Map & data accepts latitude/longitude and a 100–1200 m square. Open DEM loads Mapzen/AWS Terrarium tiles at zoom 15, decodes elevation, interpolates a 96-segment local surface and retains the reference elevation. Source resolution and datum vary; projected local distances are approximated using latitude. This is a regional visualization, not a survey. A zoom-15 pixel near Grand Rapids is approximately 3.5 m wide; the underlying survey can be coarser. Tile requests expose the chosen area to the public data host; no client imagery or project files are uploaded.
- Attribution and terms: https://registry.opendata.aws/terrain-tiles/ and https://github.com/tilezen/joerd/blob/master/docs/attribution.md . Sources include USGS and NOAA plus regional providers. Verify source-specific terms before redistribution; not all global sources are public domain.
- For high-resolution US terrain, prefer original USGS 3DEP public-domain 1 m DEMs (where available) and verified classified LiDAR. See https://www.usgs.gov/3d-elevation-program/ and https://data.usgs.gov/datacatalog/data/USGS%3A77ae0551-c61e-4979-aedd-d797abdcde0e .
- The existing Studio ground-grid JSON can be imported locally without reprojecting or changing its documented frame. A user-authorized local north-up aerial image matching the exact square extent may be draped onto the mesh. This is not automatic image registration. Review imagery rights before use; no Google Street View, screenshots, third-party panoramas or automatic street imagery ingestion.
- Copy DEM location link creates a URL with public elevation coordinates and width; avoid sharing private property coordinates without consent. Download viewpoint JSON saves source, frame and camera state for future project integration. It is not a complete project, asset archive, or authenticated GitHub write. Shared links reload the DEM at center, not the exact viewpoint or imagery.

## Acceptance

Run `node --test test/studio-explorer.test.js`. The Pages workflow runs this alongside the existing studio tests and checks the built Explorer route. The Chromium smoke test opens the synthetic landscape, switches modes and operates each stick. Real external DEM delivery, device multi-touch and local aerial registration still require manual acceptance. No data was acquired or committed for an actual client site.
