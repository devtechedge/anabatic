import { describe, expect, it } from "vitest";
import {
  CHUNK_SAMPLES,
  CHUNKS_PER_AXIS,
  CHUNK_SIZE,
  SNOWLINE,
  TREELINE,
} from "@/lib/soar/constants";
import {
  buildChunkField,
  buildChunkMesh,
  chunkOrigin,
  heightAt,
  scatterPoints,
  vertexColour,
} from "@/lib/soar/terrain";

const SEED = 987654;
const PALETTE = {
  granite: { r: 0.42, g: 0.4, b: 0.47 },
  rockDark: { r: 0.29, g: 0.27, b: 0.34 },
  snow: { r: 0.96, g: 0.95, b: 0.96 },
  meadow: { r: 0.53, g: 0.57, b: 0.35 },
};

function heightFingerprint(seed: number): string {
  let hash = 2166136261;
  for (let i = -3; i <= 3; i += 1) {
    for (let j = -3; j <= 3; j += 1) {
      const h = heightAt(i * 997, j * 1013, seed);
      const bits = Math.round(h * 1000);
      hash ^= bits;
      hash = Math.imul(hash, 16777619);
    }
  }
  return (hash >>> 0).toString(16);
}

describe("seeded heightfield", () => {
  it("returns identical heights for the same seed", () => {
    expect(heightFingerprint(SEED)).toBe(heightFingerprint(SEED));
    for (let i = -2; i <= 2; i += 1) {
      expect(heightAt(i * 500, i * -300, SEED)).toBe(heightAt(i * 500, i * -300, SEED));
    }
  });

  it("changes the world when the seed changes", () => {
    expect(heightFingerprint(SEED)).not.toBe(heightFingerprint(SEED + 99));
  });

  it("keeps elevations inside the briefed valley and peak bands", () => {
    for (let i = -6; i <= 6; i += 1) {
      for (let j = -6; j <= 6; j += 1) {
        const h = heightAt(i * 480, j * 480, SEED);
        expect(h).toBeGreaterThanOrEqual(880);
        expect(h).toBeLessThanOrEqual(2700);
      }
    }
  });

  it("produces watertight borders between neighbouring chunks", () => {
    const a = buildChunkField(0, 0, SEED);
    const b = buildChunkField(1, 0, SEED);
    const c = buildChunkField(0, 1, SEED);
    for (let j = 0; j < CHUNK_SAMPLES; j += 1) {
      // Right edge of chunk (0,0) equals left edge of chunk (1,0).
      expect(a[j * CHUNK_SAMPLES + (CHUNK_SAMPLES - 1)]).toBe(b[j * CHUNK_SAMPLES]);
      // Bottom edge of chunk (0,0) equals top edge of chunk (0,1).
      expect(a[(CHUNK_SAMPLES - 1) * CHUNK_SAMPLES + j]).toBe(c[j]);
    }
  });
});

describe("chunk meshing", () => {
  it("drops triangle count through the LOD ladder", () => {
    const field = buildChunkField(3, 3, SEED);
    const lod0 = buildChunkMesh(field, 3, 3, 0, PALETTE);
    const lod1 = buildChunkMesh(field, 3, 3, 1, PALETTE);
    const lod3 = buildChunkMesh(field, 3, 3, 3, PALETTE);
    expect(lod0.triangleCount).toBeGreaterThan(131_000);
    expect(lod1.triangleCount).toBeLessThan(lod0.triangleCount / 3);
    expect(lod3.triangleCount).toBeLessThan(3000);
    expect(lod0.indices.length).toBe(lod0.triangleCount * 3);
    expect(lod0.vertexCount).toBeGreaterThan(lod3.vertexCount);
  });

  it("emits finite positions and normals with unit-ish lengths", () => {
    const field = buildChunkField(2, 2, SEED);
    const mesh = buildChunkMesh(field, 2, 2, 2, PALETTE);
    for (let i = 0; i < 60; i += 1) {
      const nx = mesh.normals[i * 3] ?? 0;
      const ny = mesh.normals[i * 3 + 1] ?? 0;
      const nz = mesh.normals[i * 3 + 2] ?? 0;
      const px = mesh.positions[i * 3] ?? 0;
      expect(Number.isFinite(px)).toBe(true);
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 3);
    }
  });
});

describe("terrain colouring", () => {
  it("is snow above the snowline on flat ground", () => {
    const snow = vertexColour(SNOWLINE + 250, 0, PALETTE);
    expect(snow.r).toBeCloseTo(PALETTE.snow.r, 2);
    expect(snow.b).toBeGreaterThan(0.9);
  });

  it("is meadow below the tree line and dark rock on cliffs", () => {
    const meadow = vertexColour(1750, 0.05, PALETTE);
    expect(meadow.g).toBeGreaterThan(meadow.r);
    expect(meadow.g).toBeGreaterThan(meadow.b);
    const cliff = vertexColour(2100, 0.9, PALETTE);
    // Cliffs read darker than meadow and lean blue-grey, not green.
    expect(cliff.r).toBeLessThan(meadow.r);
    expect(cliff.g).toBeLessThan(meadow.g);
    expect(cliff.b).toBeCloseTo(PALETTE.rockDark.b, 1);
  });
});

describe("scatter", () => {
  it("fills the exact briefed counts, deterministically", () => {
    const trees = scatterPoints(SEED, 4000, "tree");
    expect(trees).toHaveLength(4000);
    expect(scatterPoints(SEED, 4000, "tree")).toEqual(trees);
    const rocks = scatterPoints(SEED, 600, "rock");
    expect(rocks).toHaveLength(600);
  });

  it("keeps every conifer below the tree line", () => {
    for (const tree of scatterPoints(SEED, 400, "tree")) {
      expect(tree.y).toBeLessThanOrEqual(TREELINE - 60);
      expect(tree.scale).toBeGreaterThan(0.7);
    }
  });

  it("varies the forest with the seed", () => {
    const a = scatterPoints(SEED, 50, "tree");
    const b = scatterPoints(SEED + 7, 50, "tree");
    expect(a).not.toEqual(b);
  });
});

describe("chunk layout", () => {
  it("lays out 49 chunks across the meshed square", () => {
    expect(CHUNKS_PER_AXIS * CHUNKS_PER_AXIS).toBe(49);
    expect(chunkOrigin(0, 0).x).toBe(-2975);
    expect(chunkOrigin(6, 6).x + CHUNK_SIZE).toBe(2975);
  });
});
