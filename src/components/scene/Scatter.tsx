"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { scatterPoints, type ScatterPoint } from "@/lib/soar/terrain";
import { useSimStore } from "@/store";

// BRIEF.md section 3: exactly 4,000 conifers and 600 rocks.
const TREE_COUNT = 4000;
const ROCK_COUNT = 600;
const TREE_NEAR_M = 1000;
const ROCK_NEAR_M = 800;
/** Instances re-sort by camera distance after the camera moves this far. */
const LOD_REASSIGN_M = 50;

const CONIFER = 0x2e4a3a;
const TRUNK = 0x4a4657;
const GRANITE = 0x6c6577;

// Scratch objects for per-instance matrix composition.
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _matrix = new THREE.Matrix4();

/** Bakes a flat vertex colour into a geometry so parts can be merged. */
function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const colour = new THREE.Color(hex);
  const positions = geometry.getAttribute("position");
  const colours = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i += 1) {
    colours[i * 3] = colour.r;
    colours[i * 3 + 1] = colour.g;
    colours[i * 3 + 2] = colour.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return geometry;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error("scatter geometry merge failed: attribute mismatch");
  return merged;
}

/** Near-LOD conifer: trunk plus three canopy tiers, about 8.5 m tall. */
function buildTreeNear(): THREE.BufferGeometry {
  const trunk = paint(new THREE.CylinderGeometry(0.18, 0.3, 2.4, 5).translate(0, 1.2, 0), TRUNK);
  const lower = paint(new THREE.ConeGeometry(2.5, 3.8, 7).translate(0, 3.4, 0), CONIFER);
  const middle = paint(new THREE.ConeGeometry(1.85, 3.1, 7).translate(0, 5.4, 0), CONIFER);
  const upper = paint(new THREE.ConeGeometry(1.2, 2.5, 7).translate(0, 7.2, 0), CONIFER);
  return mergeParts([trunk, lower, middle, upper]);
}

/** Far-LOD conifer: one tapered silhouette, same height as the near tree. */
function buildTreeFar(): THREE.BufferGeometry {
  return paint(new THREE.ConeGeometry(2.3, 8.4, 5).translate(0, 4.2, 0), CONIFER);
}

/**
 * Deterministic lumpy rock: vertices push along their own direction by a
 * hash of their position, so near and far LODs deform identically and no
 * cracks appear where the two shapes meet at the split distance.
 */
function buildRock(detail: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1.3, detail);
  const positions = geometry.getAttribute("position");
  const vertex = new THREE.Vector3();
  for (let i = 0; i < positions.count; i += 1) {
    vertex.fromBufferAttribute(positions, i);
    const noise = Math.sin(vertex.x * 12.9898 + vertex.y * 78.233 + vertex.z * 37.719) * 43758.5453;
    const hash = noise - Math.floor(noise);
    vertex.multiplyScalar(0.78 + 0.44 * hash);
    vertex.y *= 0.7;
    positions.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  geometry.computeVertexNormals();
  return paint(geometry, GRANITE);
}

interface InstancedScatterProps {
  points: ScatterPoint[];
  nearGeometry: THREE.BufferGeometry;
  farGeometry: THREE.BufferGeometry;
  material: THREE.Material;
  nearRadiusM: number;
}

/**
 * One scatter kind split across two InstancedMesh LODs. Instances are
 * re-sorted by horizontal camera distance whenever the camera has moved
 * past LOD_REASSIGN_M, and each mesh renders only its live count.
 */
function InstancedScatter({
  points,
  nearGeometry,
  farGeometry,
  material,
  nearRadiusM,
}: InstancedScatterProps) {
  const nearRef = useRef<THREE.InstancedMesh>(null);
  const farRef = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((state) => state.camera);
  const assignedRef = useRef<ScatterPoint[] | null>(null);
  const lastCameraRef = useRef(new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0));

  useFrame(() => {
    const near = nearRef.current;
    const far = farRef.current;
    if (!near || !far) return;

    const moved = Math.hypot(
      camera.position.x - lastCameraRef.current.x,
      camera.position.z - lastCameraRef.current.z,
    );
    if (assignedRef.current === points && moved < LOD_REASSIGN_M) return;
    assignedRef.current = points;
    lastCameraRef.current.copy(camera.position);

    let nearCount = 0;
    let farCount = 0;
    for (let i = 0; i < points.length; i += 1) {
      const point = points[i];
      const distance = Math.hypot(camera.position.x - point.x, camera.position.z - point.z);
      const target = distance < nearRadiusM ? near : far;
      const index = distance < nearRadiusM ? nearCount : farCount;
      if (distance < nearRadiusM) nearCount += 1;
      else farCount += 1;
      _position.set(point.x, point.y, point.z);
      _quaternion.setFromAxisAngle(_up, point.yaw);
      _scale.setScalar(point.scale);
      _matrix.compose(_position, _quaternion, _scale);
      target.setMatrixAt(index, _matrix);
    }

    near.count = nearCount;
    far.count = farCount;
    near.instanceMatrix.needsUpdate = true;
    far.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh
        ref={nearRef}
        args={[nearGeometry, material, Math.max(points.length, 1)]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={farRef}
        args={[farGeometry, material, Math.max(points.length, 1)]}
        frustumCulled={false}
      />
    </>
  );
}

/**
 * The seeded forest and rock field. Geometry shapes are seed-independent;
 * the seed drives placement only, so a new world re-scatters without
 * rebuilding meshes.
 */
export default function Scatter() {
  const seed = useSimStore((state) => state.seed);
  const treePoints = useMemo(() => scatterPoints(seed, TREE_COUNT, "tree"), [seed]);
  const rockPoints = useMemo(() => scatterPoints(seed, ROCK_COUNT, "rock"), [seed]);

  const treeNear = useMemo(buildTreeNear, []);
  const treeFar = useMemo(buildTreeFar, []);
  const rockNear = useMemo(() => buildRock(1), []);
  const rockFar = useMemo(() => buildRock(0), []);

  const treeMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
    [],
  );
  const rockMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }),
    [],
  );

  useEffect(
    () => () => {
      treeNear.dispose();
      treeFar.dispose();
      rockNear.dispose();
      rockFar.dispose();
      treeMaterial.dispose();
      rockMaterial.dispose();
    },
    [treeNear, treeFar, rockNear, rockFar, treeMaterial, rockMaterial],
  );

  return (
    <>
      <InstancedScatter
        points={treePoints}
        nearGeometry={treeNear}
        farGeometry={treeFar}
        material={treeMaterial}
        nearRadiusM={TREE_NEAR_M}
      />
      <InstancedScatter
        points={rockPoints}
        nearGeometry={rockNear}
        farGeometry={rockFar}
        material={rockMaterial}
        nearRadiusM={ROCK_NEAR_M}
      />
    </>
  );
}
