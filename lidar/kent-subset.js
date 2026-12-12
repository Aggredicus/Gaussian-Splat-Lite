import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const KENT_EPT = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_MI_31Co_Kent_2016_LAS_2019/ept.json";

// EPSG:3857 coordinates are used only to crop the public EPT archive.
// They are not local ground distances or a surveyed vertical reference.
export function mercator(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 85.05112878) {
    throw new Error("Invalid longitude/latitude");
  }
  const radians = Math.PI / 180;
  return [6378137 * lon * radians, 6378137 * Math.log(Math.tan(Math.PI / 4 + lat * radians / 2))];
}

export function makePlan(bbox, filename) {
  if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(Number.isFinite)) {
    throw new Error("Supply west,south,east,north in WGS84 degrees");
  }
  const [west, south, east, north] = bbox;
  if (west >= east || south >= north || east-west > .02 || north-south > .02) {
    throw new Error("Choose a nonempty property-sized bounding box (max 0.02 degrees per side)");
  }
  const [xmin, ymin] = mercator(west, south);
  const [xmax, ymax] = mercator(east, north);
  // Reject boxes not fully inside the Kent EPT conforming extent.
  // This bounding box is not a guarantee of actual point coverage.
  if (xmin < -9550670 || xmax > -9497288 || ymin < 5275559 || ymax > 5356724) {
    throw new Error("Outside the verified Kent County EPT extent");
  }
  return {
    pipeline: [
      { type: "readers.ept", filename: KENT_EPT, bounds: "(["
        + xmin + "," + xmax + "],[" + ymin + "," + ymax + "])" },
      { type: "writers.las", filename, compression: true, minor_version: 4,
        dataformat_id: 6, extra_dims: "all", scale_x: .01, scale_y: .01, scale_z: .01,
        offset_x: "auto", offset_y: "auto", offset_z: "auto" },
    ],
  };
}

function main(args) {
  if (args.length < 2 || args.length > 3 || (args[2] && args[2] !== "--download")) {
    throw new Error("Usage: node lidar/kent-subset.js west,south,east,north NEW_PRIVATE_OUTPUT_DIR [--download]");
  }
  const bbox = args[0].split(",").map(x => x.trim() === "" ? NaN : Number(x));
  const output = resolve(args[1]);
  const plan = makePlan(bbox, resolve(output, "kent.laz"));
  // A new directory prevents accidental replacement of existing data.
  mkdirSync(output, { mode: 0o700 });
  const planPath = resolve(output, "pdal.json");
  writeFileSync(planPath, JSON.stringify(plan, null, 2), { flag: "wx" });
  const manifest = {
    schema: "gsl-lidar-source", version: 1, source: KENT_EPT,
    bboxWgs84: bbox, acquisitionStart: "2017-11-27", acquisitionEnd: "2018-05-02",
    qualityLevel: "QL2", horizontalCrs: "EPSG:3857",
    verticalDatum: "unverified; do not assume NAVD88 or ellipsoid",
    sampling: "native EPT detail requested; no thinning or ground-only filtering",
    use: "reference point cloud, not a property survey",
    status: "planned",
  };
  const manifestPath = resolve(output, "source.json");
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), { flag: "wx" });
  if (args[2] === "--download") {
    const result = spawnSync("pdal", ["pipeline", planPath], { stdio: "inherit" });
    if (result.error || result.status !== 0) {
      throw new Error("PDAL failed: " + (result.error?.message ?? result.status));
    }
    manifest.status = "pdal-exit-success; inspect point count and coverage";
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  }
  process.stdout.write(planPath + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(process.argv.slice(2)); }
  catch (error) { process.stderr.write(error.message + "\n"); process.exitCode = 1; }
}
