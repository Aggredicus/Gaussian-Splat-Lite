// Shared interchange contract: rows run north to south, columns west to east.
export const TERRAIN_SIZE = 40;
export const TERRAIN_SEGMENTS = 80;
export const TERRAIN_COUNT = (TERRAIN_SEGMENTS + 1) ** 2;
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const nonempty = (v) => typeof v === "string" && v.trim().length > 0 && v.length <= 512;
export function gridCount(size, segments) {
  if (!finite(size) || size < 10 || size > 200 || !Number.isInteger(segments) || segments < 10 || segments > 200)
    throw new Error("Grid size must be 10–200 m with 10–200 segments");
  return (segments + 1) ** 2;
}
export function validateTerrain(data) {
  if (data?.schema !== "gsl-ground-grid" || ![1,2].includes(data.version) ||
      (data.version === 1 && (data.size !== TERRAIN_SIZE || data.segments !== TERRAIN_SEGMENTS)) ||
      !Array.isArray(data.heights) || data.heights.length !== gridCount(data.size,data.segments) ||
      !data.heights.every(v => finite(v) && Math.abs(v) <= 50)) {
    throw new Error("Expected a complete supported ground grid with relative heights within ±50 m");
  }
  const f = data.frame;
  if (!f || f.axes !== "east-up-south" || f.units !== "m" ||
      !nonempty(f.horizontalCrs) || /3857|4326/i.test(f.horizontalCrs) ||
      !nonempty(f.verticalDatum) || /unknown|unverified/i.test(f.verticalDatum) ||
      !Array.isArray(f.origin) || f.origin.length !== 3 || !f.origin.every(finite)) {
    throw new Error("A metric projected CRS, documented vertical datum and [E,N,Z] origin are required");
  }
  if (!nonempty(data.source) || data.method !== "class-2 IDW" ||
      !finite(data.maxSearchRadius) || data.maxSearchRadius <= 0 || data.maxSearchRadius > 5 ||
      !Number.isSafeInteger(data.groundPointCount) || data.groundPointCount < 3) {
    throw new Error("Missing or invalid LiDAR provenance");
  }
  return data;
}
export function terrainDifference(baseline, design, size=TERRAIN_SIZE, segments=TERRAIN_SEGMENTS) {
  const count=gridCount(size,segments);
  if (baseline.length !== count || design.length !== count ||
      !baseline.every(finite) || !design.every(finite)) throw new Error("Invalid height arrays");
  const n = segments + 1;
  const area = (size / segments) ** 2 / 2;
  let cut = 0, fill = 0;
  // Exact integration of signed linear height differences over the mesh;
  // cut and fill separately use vertex-lumped quadrature (approximate at zero crossings).
  const add = (i,j,k) => {
    for (const idx of [i,j,k]) {
      const d = (design[idx] - baseline[idx]) * area / 3;
      if (d > 0) fill += d; else cut -= d;
    }
  };
  for (let row=0;row<segments;row++) {
    for (let col=0;col<segments;col++) {
      const a=row*n+col,b=a+n,c=b+1,d=a+1;
      add(a,b,d);add(b,c,d);
    }
  }
  return {cut,fill,net:fill-cut};
}
