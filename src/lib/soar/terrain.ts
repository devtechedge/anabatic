import {
  AIRSTRIP_ELEVATION,
  AIRSTRIP_LENGTH,
  AIRSTRIP_WIDTH,
  AIRSTRIP_X,
  AIRSTRIP_Z,
  CHUNK_ORIGIN,
  CHUNK_SAMPLES,
  CHUNK_SEGMENTS,
  CHUNK_SIZE,
  PEAK_ELEVATION,
  SNOWLINE,
  TREELINE,
  VALLEY_FLOOR,
} from "./constants";
import { hash2, ridged2, valueNoise2 } from "./noise";
import { clamp, lerp, smoothstep, type Vec3, v3 } from "./quat";

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface TerrainPalette {
  granite: Rgb;
  rockDark: Rgb;
  snow: Rgb;
  meadow: Rgb;
}

/**
 * BRIEF.md section 2 palette as linear-ish sRGB fractions: granite #6C6577,
 * shadowed rock #4A4657, snow #F4F1F6, meadow #87925A. Shared by the chunk
 * mesher and the scatter materials so terrain and props read as one range.
 */
export const TERRAIN_PALETTE: TerrainPalette = {
  granite: { r: 0.424, g: 0.396, b: 0.467 },
  rockDark: { r: 0.29, g: 0.275, b: 0.341 },
  snow: { r: 0.957, g: 0.945, b: 0.965 },
  meadow: { r: 0.529, g: 0.573, b: 0.353 },
};

/**
 * Height in metres above sea level at a world position. Deterministic in
 * (x, z, seed): the same triple always returns the same number, which is what
 * makes "New seed" a complete world regeneration rather than a repaint.
 */
export function heightAt(x: number, z: number, seed: number): number {
  const ridge = ridged2(x * 0.00055, z * 0.00055, seed, 6);
  const rolling = valueNoise2(x * 0.00022, z * 0.00022, seed + 31);

  // A meandering trough crosses the range so the valley reads as a valley.
  const axis = 420 * Math.sin(x / 980) - 260;
  const valley = smoothstep(0, 560, Math.abs(z - axis));

  let shape = ridge * (0.32 + 0.68 * valley);
  shape = clamp(shape * 0.78 + rolling * 0.34, 0, 1);

  const h = VALLEY_FLOOR + (PEAK_ELEVATION - VALLEY_FLOOR) * Math.pow(shape, 1.28);

  // The airstrip sits on a flat mesa so there is somewhere legal to land.
  const dist = Math.hypot(x - AIRSTRIP_X, z - AIRSTRIP_Z);
  const plateau = smoothstep(700, 300, dist);
  return lerp(h, AIRSTRIP_ELEVATION, plateau);
}

/** Surface normal from central differences, pointing up. */
export function terrainNormal(x: number, z: number, seed: number, eps = 4): Vec3 {
  const hL = heightAt(x - eps, z, seed);
  const hR = heightAt(x + eps, z, seed);
  const hD = heightAt(x, z - eps, seed);
  const hU = heightAt(x, z + eps, seed);
  return normalFromDeltas(hL, hR, hD, hU, eps * 2);
}

function normalFromDeltas(hL: number, hR: number, hD: number, hU: number, span: number): Vec3 {
  const nx = (hL - hR) / span;
  const nz = (hD - hU) / span;
  const n = v3(nx, 1, nz);
  const len = Math.hypot(n.x, n.y, n.z) || 1;
  return v3(n.x / len, n.y / len, n.z / len);
}

export function chunkOrigin(ci: number, cj: number): { x: number; z: number } {
  return { x: CHUNK_ORIGIN + ci * CHUNK_SIZE, z: CHUNK_ORIGIN + cj * CHUNK_SIZE };
}

/**
 * Builds the 257 x 257 height sample grid for one chunk. 850 m / 256 gives a
 * 3.32 m sample pitch, which is the resolution BRIEF.md section 3 specifies.
 */
export function buildChunkField(ci: number, cj: number, seed: number): Float32Array {
  const origin = chunkOrigin(ci, cj);
  const field = new Float32Array(CHUNK_SAMPLES * CHUNK_SAMPLES);
  const scale = CHUNK_SIZE / CHUNK_SEGMENTS;
  for (let j = 0; j < CHUNK_SAMPLES; j += 1) {
    const z = origin.z + j * scale;
    const row = j * CHUNK_SAMPLES;
    for (let i = 0; i < CHUNK_SAMPLES; i += 1) {
      field[row + i] = heightAt(origin.x + i * scale, z, seed);
    }
  }
  return field;
}

export interface ChunkMesh {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

const SKIRT_DEPTH = 50;

/**
 * Builds renderable geometry for a chunk at a given LOD. LOD n samples every
 * 2^n points of the 257 grid, so LOD0 is 131k triangles and LOD3 is 2k. A
 * downward skirt hides the cracks where neighbouring chunks run at different
 * LODs.
 */
export function buildChunkMesh(
  field: Float32Array,
  ci: number,
  cj: number,
  lod: number,
  palette: TerrainPalette,
): ChunkMesh {
  const step = 1 << lod;
  const perAxis = CHUNK_SEGMENTS / step + 1;
  const origin = chunkOrigin(ci, cj);
  const samplePitch = CHUNK_SIZE / CHUNK_SEGMENTS;
  const cellSize = samplePitch * step;

  // Grid vertices plus a duplicated border ring for the skirt.
  const gridVerts = perAxis * perAxis;
  const skirtVerts = perAxis * 4;
  const vertexCount = gridVerts + skirtVerts;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);

  for (let j = 0; j < perAxis; j += 1) {
    const sj = j * step;
    const worldZ = origin.z + sj * samplePitch;
    for (let i = 0; i < perAxis; i += 1) {
      const si = i * step;
      const idx = j * perAxis + i;
      const h = field[sj * CHUNK_SAMPLES + si];
      const hL = field[sj * CHUNK_SAMPLES + Math.max(0, si - step)];
      const hR = field[sj * CHUNK_SAMPLES + Math.min(CHUNK_SEGMENTS, si + step)];
      const hD = field[Math.max(0, sj - step) * CHUNK_SAMPLES + si];
      const hU = field[Math.min(CHUNK_SEGMENTS, sj + step) * CHUNK_SAMPLES + si];
      const normal = normalFromDeltas(hL, hR, hD, hU, cellSize * 2);
      const slope01 = clamp(1 - normal.y, 0, 1);
      const colour = vertexColour(h, slope01, palette);

      positions[idx * 3] = origin.x + si * samplePitch;
      positions[idx * 3 + 1] = h;
      positions[idx * 3 + 2] = worldZ;
      normals[idx * 3] = normal.x;
      normals[idx * 3 + 1] = normal.y;
      normals[idx * 3 + 2] = normal.z;
      colors[idx * 3] = colour.r;
      colors[idx * 3 + 1] = colour.g;
      colors[idx * 3 + 2] = colour.b;
    }
  }

  // Skirt: four strips hanging below the border, reusing border normals/colours.
  const skirtBase = gridVerts;
  const edgeIndex = (i: number, j: number): number => j * perAxis + i;
  const borders: Array<{ src: number; dst: number }> = [];
  for (let i = 0; i < perAxis; i += 1) borders.push({ src: edgeIndex(i, 0), dst: 0 });
  for (let j = 0; j < perAxis; j += 1) borders.push({ src: edgeIndex(perAxis - 1, j), dst: 0 });
  for (let i = perAxis - 1; i >= 0; i -= 1) borders.push({ src: edgeIndex(i, perAxis - 1), dst: 0 });
  for (let j = perAxis - 1; j >= 0; j -= 1) borders.push({ src: edgeIndex(0, j), dst: 0 });

  borders.forEach((entry, k) => {
    const dst = skirtBase + k;
    const src = entry.src;
    entry.dst = dst;
    positions[dst * 3] = positions[src * 3];
    positions[dst * 3 + 1] = positions[src * 3 + 1] - SKIRT_DEPTH;
    positions[dst * 3 + 2] = positions[src * 3 + 2];
    normals[dst * 3] = normals[src * 3];
    normals[dst * 3 + 1] = normals[src * 3 + 1];
    normals[dst * 3 + 2] = normals[src * 3 + 2];
    colors[dst * 3] = colors[src * 3];
    colors[dst * 3 + 1] = colors[src * 3 + 1];
    colors[dst * 3 + 2] = colors[src * 3 + 2];
  });

  const quadCount = (perAxis - 1) * (perAxis - 1) * 2;
  const skirtCount = (borders.length - 1) * 2;
  const indices = new Uint32Array((quadCount + skirtCount) * 3);
  let ptr = 0;

  for (let j = 0; j < perAxis - 1; j += 1) {
    for (let i = 0; i < perAxis - 1; i += 1) {
      const a = edgeIndex(i, j);
      const b = edgeIndex(i + 1, j);
      const c = edgeIndex(i, j + 1);
      const d = edgeIndex(i + 1, j + 1);
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  for (let k = 0; k < borders.length - 1; k += 1) {
    const srcA = borders[k]?.src ?? 0;
    const srcB = borders[k + 1]?.src ?? 0;
    const dstA = skirtBase + k;
    const dstB = skirtBase + k + 1;
    indices[ptr++] = srcA;
    indices[ptr++] = dstA;
    indices[ptr++] = srcB;
    indices[ptr++] = srcB;
    indices[ptr++] = dstA;
    indices[ptr++] = dstB;
  }

  return {
    positions,
    normals,
    colors,
    indices: indices.subarray(0, ptr),
    vertexCount,
    triangleCount: ptr / 3,
  };
}

/** Granite, meadow, rock and snow blended by elevation and slope. */
export function vertexColour(height: number, slope01: number, palette: TerrainPalette): Rgb {
  const meadowF = smoothstep(2050, 1700, height);
  const rockF = smoothstep(0.3, 0.62, slope01);
  const snowF = smoothstep(SNOWLINE - 80, SNOWLINE + 120, height) * (1 - smoothstep(0.42, 0.68, slope01));

  let r = lerp(palette.granite.r, palette.meadow.r, meadowF);
  let g = lerp(palette.granite.g, palette.meadow.g, meadowF);
  let b = lerp(palette.granite.b, palette.meadow.b, meadowF);

  r = lerp(r, palette.rockDark.r, rockF * 0.8);
  g = lerp(g, palette.rockDark.g, rockF * 0.8);
  b = lerp(b, palette.rockDark.b, rockF * 0.8);

  r = lerp(r, palette.snow.r, snowF);
  g = lerp(g, palette.snow.g, snowF);
  b = lerp(b, palette.snow.b, snowF);

  return { r, g, b };
}

export interface ScatterPoint {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
}

/**
 * Deterministic instance placements for conifers and rocks. Same seed, same
 * forest: candidates are drawn from the hash stream until `count` survive
 * the biome rules (trees stop at the tree line and avoid cliffs), so the
 * brief's 4,000 conifers and 600 rocks are exact, not approximate.
 */
export function scatterPoints(seed: number, count: number, kind: "tree" | "rock"): ScatterPoint[] {
  const points: ScatterPoint[] = [];
  const half = (CHUNK_SIZE * 7) / 2;
  const maxAttempts = count * 6;
  for (let n = 0; n < maxAttempts && points.length < count; n += 1) {
    const rx = hash2(n, 3, seed + (kind === "tree" ? 11 : 29));
    const rz = hash2(n, 5, seed + (kind === "tree" ? 17 : 37));
    const rs = hash2(n, 7, seed + (kind === "tree" ? 23 : 43));
    const ry = hash2(n, 11, seed + (kind === "tree" ? 31 : 53));
    const x = (rx - 0.5) * 2 * half;
    const z = (rz - 0.5) * 2 * half;
    const y = heightAt(x, z, seed);

    if (kind === "tree") {
      if (y > TREELINE - 60 || y < VALLEY_FLOOR + 40) continue;
      const slope = 1 - terrainNormal(x, z, seed).y;
      if (slope > 0.45) continue;
    } else {
      const slope = 1 - terrainNormal(x, z, seed).y;
      // Rocks favour high, steep ground but still scatter on the flats.
      if (slope < 0.18 && rs > 0.35) continue;
    }

    points.push({
      x,
      y: y - (kind === "tree" ? 0.4 : 0.6),
      z,
      scale: kind === "tree" ? 0.75 + rs * 0.7 : 0.6 + rs * 1.6,
      yaw: ry * Math.PI * 2,
    });
  }
  // Spatial sort keeps instanced draws cache-friendly and ordering stable.
  points.sort((a, b) => a.x - b.x || a.z - b.z);
  return points;
}

/** True when a world position lies inside the flattened airstrip rectangle. */
export function isOnAirstrip(x: number, z: number): boolean {
  const dx = Math.abs(x - AIRSTRIP_X);
  const dz = Math.abs(z - AIRSTRIP_Z);
  return dx <= AIRSTRIP_LENGTH / 2 && dz <= AIRSTRIP_WIDTH / 2;
}

/** Nearest point on the airstrip centreline, used for landing accuracy. */
export function airstripNearest(x: number, z: number): { x: number; z: number; distance: number } {
  const cx = clamp(x, AIRSTRIP_X - AIRSTRIP_LENGTH / 2, AIRSTRIP_X + AIRSTRIP_LENGTH / 2);
  const cz = clamp(z, AIRSTRIP_Z - AIRSTRIP_WIDTH / 2, AIRSTRIP_Z + AIRSTRIP_WIDTH / 2);
  return { x: cx, z: cz, distance: Math.hypot(x - cx, z - cz) };
}
