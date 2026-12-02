"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  CHUNKS_PER_AXIS,
  CHUNK_SIZE,
  MAX_CHUNK_LADDER,
} from "@/lib/soar/constants";
import {
  buildChunkField,
  buildChunkMesh,
  chunkOrigin,
  TERRAIN_PALETTE,
  type ChunkMesh,
} from "@/lib/soar/terrain";
import { useSimStore } from "@/store";
import { CLOUD_SHADOW_COUNT, cloudShadowUniform } from "./cloudShadow";

/** Milliseconds of build work per frame while the range is loading. */
const BUILD_BUDGET_MS = 12;
/** Seconds between camera-distance LOD checks once the world exists. */
const LOD_POLL_S = 0.5;
/** Milliseconds of mesh rebuilding allowed per LOD poll. */
const LOD_BUDGET_MS = 6;

/**
 * LOD ladder by horizontal distance to the chunk centre: LOD0 (131k tris)
 * under the camera, LOD3 (2k) at the far edge of the 6 km domain.
 */
function lodForDistance(distanceM: number): number {
  if (distanceM < 650) return 0;
  if (distanceM < 1500) return 1;
  if (distanceM < 2800) return 2;
  return MAX_CHUNK_LADDER;
}

interface ChunkEntry {
  ci: number;
  cj: number;
  /** 257 x 257 height samples, cached so LOD changes skip the noise. */
  field: Float32Array | null;
  lod: number;
  geometry: THREE.BufferGeometry | null;
  mesh: THREE.Mesh | null;
}

function toGeometry(data: ChunkMesh): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(data.colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  // Positions are world-space, so the bounds must be too, or frustum
  // culling would drop chunks that are on screen.
  geometry.computeBoundingSphere();
  return geometry;
}

function meshChunk(
  entry: ChunkEntry,
  group: THREE.Group,
  lod: number,
  seed: number,
  material: THREE.Material,
): void {
  if (!entry.field) entry.field = buildChunkField(entry.ci, entry.cj, seed);
  const data = buildChunkMesh(entry.field, entry.ci, entry.cj, lod, TERRAIN_PALETTE);
  const geometry = toGeometry(data);
  entry.geometry?.dispose();
  entry.geometry = geometry;
  if (!entry.mesh) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    // Geometry already sits in world space, so the transform never changes.
    mesh.matrixAutoUpdate = false;
    entry.mesh = mesh;
    group.add(mesh);
  } else {
    entry.mesh.geometry = geometry;
  }
  entry.lod = lod;
}

function disposeEntries(entries: ChunkEntry[] | null, group: THREE.Group | null): void {
  for (const child of [...(group?.children ?? [])]) {
    group?.remove(child);
    if (child instanceof THREE.Mesh) child.geometry.dispose();
  }
  for (const entry of entries ?? []) {
    entry.geometry?.dispose();
    entry.field = null;
    entry.geometry = null;
    entry.mesh = null;
    entry.lod = -1;
  }
}

/**
 * The 7 x 7 chunk grid (BRIEF.md section 3). Chunks are meshed incrementally
 * inside the frame loop with a per-frame time budget, so the loading overlay
 * can report real 0 to 49 progress instead of freezing on one long build,
 * and the LOD ladder re-meshes from cached height fields as the camera moves.
 */
export default function Terrain() {
  const groupRef = useRef<THREE.Group>(null);
  const entriesRef = useRef<ChunkEntry[] | null>(null);
  const builtRef = useRef(0);
  const lodTimerRef = useRef(0);
  const worldRef = useRef({ seed: -1, version: -1 });
  const camera = useThree((state) => state.camera);

  const material = useMemo(() => {
    const standard = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0,
    });
    // Cloud shadows (BRIEF.md section 4): darken the ground beneath each
    // cumulus puff. Geometry is world-space, so the vertex position is the
    // world position directly.
    standard.onBeforeCompile = (shader) => {
      shader.uniforms.uClouds = cloudShadowUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec3 vAnabaticWorld;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvAnabaticWorld = position;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform vec4 uClouds[${CLOUD_SHADOW_COUNT}];
varying vec3 vAnabaticWorld;`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
{
  float cloudShade = 1.0;
  for (int i = 0; i < ${CLOUD_SHADOW_COUNT}; i++) {
    vec4 cloud = uClouds[i];
    float distanceToCloud = length(vAnabaticWorld.xz - cloud.xy);
    float blob = 1.0 - smoothstep(cloud.z * 0.4, cloud.z, distanceToCloud);
    cloudShade = min(cloudShade, 1.0 - blob * cloud.w * 0.5);
  }
  diffuseColor.rgb *= cloudShade;
}`,
        );
    };
    standard.customProgramCacheKey = () => "anabatic-terrain-cloud-shadows";
    return standard;
  }, []);

  useEffect(
    () => () => {
      disposeEntries(entriesRef.current, groupRef.current);
      entriesRef.current = null;
      material.dispose();
    },
    [material],
  );

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const { seed, worldVersion } = useSimStore.getState();

    // A new seed tears the old range down inside the frame loop, so the
    // rebuild never races the React effect that bumped worldVersion.
    if (worldRef.current.seed !== seed || worldRef.current.version !== worldVersion) {
      disposeEntries(entriesRef.current, group);
      entriesRef.current = null;
      builtRef.current = 0;
      lodTimerRef.current = 0;
      worldRef.current = { seed, version: worldVersion };
      useSimStore.getState().setChunksReady(0);
    }

    let entries = entriesRef.current;
    if (!entries) {
      entries = [];
      for (let cj = 0; cj < CHUNKS_PER_AXIS; cj += 1) {
        for (let ci = 0; ci < CHUNKS_PER_AXIS; ci += 1) {
          entries.push({ ci, cj, field: null, lod: -1, geometry: null, mesh: null });
        }
      }
      entriesRef.current = entries;
    }

    // Initial build: time-sliced so the overlay stays smooth and truthful.
    if (builtRef.current < entries.length) {
      const deadline = performance.now() + BUILD_BUDGET_MS;
      let built = builtRef.current;
      while (built < entries.length && performance.now() < deadline) {
        const entry = entries[built];
        meshChunk(entry, group, lodForDistance(distanceToChunk(camera, entry)), seed, material);
        built += 1;
      }
      builtRef.current = built;
      useSimStore.getState().setChunksReady(built);
      return;
    }

    // Steady state: refresh LOD on a slow poll, one small budget per poll,
    // so flying never triggers a frame spike.
    lodTimerRef.current += delta;
    if (lodTimerRef.current < LOD_POLL_S) return;
    lodTimerRef.current = 0;
    const deadline = performance.now() + LOD_BUDGET_MS;
    for (const entry of entries) {
      const want = lodForDistance(distanceToChunk(camera, entry));
      if (want !== entry.lod) {
        meshChunk(entry, group, want, seed, material);
        if (performance.now() >= deadline) break;
      }
    }
  });

  return <group ref={groupRef} />;
}

function distanceToChunk(camera: THREE.Camera, entry: ChunkEntry): number {
  const origin = chunkOrigin(entry.ci, entry.cj);
  const dx = camera.position.x - (origin.x + CHUNK_SIZE / 2);
  const dz = camera.position.z - (origin.z + CHUNK_SIZE / 2);
  return Math.hypot(dx, dz);
}
