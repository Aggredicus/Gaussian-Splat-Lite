// Coordinate and navigation math, independent of the renderer.
export const TILE_ZOOM = 15;
export const TILE_PIXELS = 256;
const R = 6378137;
export function tilePlan(lat, lon, size, segments = 96) {
  if (![lat, lon, size].every(Number.isFinite) || Math.abs(lat) > 80 || Math.abs(lon) > 179.9 || size < 100 || size > 1200 || !Number.isInteger(segments) || segments < 10 || segments > 200) {
    throw new Error("Use latitude ±80°, longitude ±179.9°, and a 100–1200 m square.");
  }
  const world = TILE_PIXELS * 2 ** TILE_ZOOM;
  const phi = lat * Math.PI / 180;
  const cx = (lon + 180) / 360 * world;
  const cy = (1 - Math.asinh(Math.tan(phi)) / Math.PI) * world / 2;
  const metresPerPixel = 2 * Math.PI * R * Math.cos(phi) / world;
  const half = size / 2 / metresPerPixel;
  const x0 = Math.floor((cx - half - 1) / TILE_PIXELS);
  const x1 = Math.floor((cx + half + 1) / TILE_PIXELS);
  const y0 = Math.floor((cy - half - 1) / TILE_PIXELS);
  const y1 = Math.floor((cy + half + 1) / TILE_PIXELS);
  const tiles = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) tiles.push({ x, y, z: TILE_ZOOM });
  }
  if (tiles.length > 64) throw new Error("Area requires too many tiles. Choose a smaller region.");
  return { cx, cy, half, size, segments, metresPerPixel, tiles };
}
export function decodeElevation(r, g, b) {
  return r * 256 + g + b / 256 - 32768;
}
export function sampleTiles(plan, pixel) {
  const { cx, cy, half, segments } = plan;
  const heights = [];
  for (let row = 0; row <= segments; row++) {
    for (let col = 0; col <= segments; col++) {
      const x = cx - half + 2 * half * col / segments - 0.5;
      const y = cy - half + 2 * half * row / segments - 0.5;
      const a = Math.floor(x), b = Math.floor(y);
      const u = x - a, v = y - b;
      const h = pixel(a,b)*(1-u)*(1-v) + pixel(a+1,b)*u*(1-v) + pixel(a,b+1)*(1-u)*v + pixel(a+1,b+1)*u*v;
      if (!Number.isFinite(h)) throw new Error("Elevation coverage incomplete.");
      heights.push(h);
    }
  }
  const origin = heights[Math.floor(heights.length / 2)];
  return { origin, heights: heights.map(h => h - origin) };
}
export function terrainHeight(grid, x, z) {
  const { size, segments, heights } = grid;
  const u = Math.max(0, Math.min(segments, (x / size + .5) * segments));
  const v = Math.max(0, Math.min(segments, (z / size + .5) * segments));
  const c = Math.min(segments - 1, Math.floor(u)), r = Math.min(segments - 1, Math.floor(v));
  const a = u - c, b = v - r, i = r * (segments + 1) + c;
  const nw=heights[i], ne=heights[i+1], sw=heights[i+segments+1], se=heights[i+segments+2];
  // Matches Three.js PlaneGeometry triangles, not a bilinear approximation.
  return a+b<=1 ? nw+(ne-nw)*a+(sw-nw)*b : se+(sw-se)*(1-a)+(ne-se)*(1-b);
}
export function stickVector(dx, dy, radius) {
  const x = dx / radius, y = dy / radius, len = Math.hypot(x,y);
  if (len < .12) return {x:0,y:0};
  const strength = (Math.min(1,len)-.12)/.88;
  return {x:x/len*strength,y:y/len*strength};
}
export function advance(state, input, grid, dt) {
  const t = Math.max(0, Math.min(.05, dt));
  const yaw = state.yaw - input.lookX * 2.2 * t;
  const pitch = Math.max(-1.48, Math.min(1.48, state.pitch - input.lookY * 1.7 * t));
  const speed = state.mode === "drone" ? 12 : 2.2;
  const length = Math.max(1, Math.hypot(input.right,input.forward));
  const dx = (Math.cos(yaw)*input.right - Math.sin(yaw)*input.forward)/length;
  const dz = (-Math.sin(yaw)*input.right - Math.cos(yaw)*input.forward)/length;
  const limit = grid.size/2 - .5;
  const x = Math.max(-limit, Math.min(limit, state.x+dx*speed*t));
  const z = Math.max(-limit, Math.min(limit, state.z+dz*speed*t));
  const ground = terrainHeight(grid,x,z);
  const agl = state.mode === "drone" ? Math.max(2,Math.min(150,state.agl+input.lift*8*t)) : 1.65;
  return {...state,x,z,y:ground+agl,yaw,pitch,agl};
}
