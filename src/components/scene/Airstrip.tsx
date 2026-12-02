"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { AIRSTRIP_LENGTH, AIRSTRIP_WIDTH, AIRSTRIP_X, AIRSTRIP_Z } from "@/lib/soar/constants";
import { heightAt } from "@/lib/soar/terrain";
import { useSimStore } from "@/store";

const STRIP_ELEVATION_OFFSET = 0.25;
const SIGNAL_ORANGE = "#FF7A2F";

/**
 * The 420 x 54 m grass airstrip on the 1,650 m plateau (BRIEF.md section
 * 3): west threshold, threshold markers, windsock, mountain hut. The strip
 * itself is clickable: pins the airstrip selection panel.
 */
export default function Airstrip() {
  const seed = useSimStore((state) => state.seed);

  const baseY = useMemo(() => heightAt(AIRSTRIP_X, AIRSTRIP_Z, seed), [seed]);
  const y = baseY + STRIP_ELEVATION_OFFSET;
  const westX = AIRSTRIP_X - AIRSTRIP_LENGTH / 2;

  return (
    <group>
      {/* Grass runway. */}
      <mesh
        position={[AIRSTRIP_X, y, AIRSTRIP_Z]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onClick={(event) => {
          event.stopPropagation();
          useSimStore.getState().setSelection("airstrip");
        }}
      >
        <planeGeometry args={[AIRSTRIP_LENGTH, AIRSTRIP_WIDTH]} />
        <meshStandardMaterial color="#6e7a52" roughness={0.95} metalness={0} />
      </mesh>

      {/* Centre line. */}
      <mesh position={[AIRSTRIP_X, y + 0.02, AIRSTRIP_Z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[AIRSTRIP_LENGTH - 20, 1.6]} />
        <meshStandardMaterial color="#dfe3d8" roughness={0.9} />
      </mesh>

      {/* Threshold markers: signal-orange bars at both ends. */}
      {[westX + 3, westX + AIRSTRIP_LENGTH - 3].map((x, i) => (
        <mesh key={i} position={[x, y + 0.03, AIRSTRIP_Z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[3, AIRSTRIP_WIDTH - 4]} />
          <meshStandardMaterial color={SIGNAL_ORANGE} emissive={SIGNAL_ORANGE} emissiveIntensity={0.25} roughness={0.8} />
        </mesh>
      ))}

      {/* West threshold block pair. */}
      {[-AIRSTRIP_WIDTH / 2 + 4, AIRSTRIP_WIDTH / 2 - 4].map((z, i) => (
        <mesh key={i} position={[westX + 1.5, y + 0.04, AIRSTRIP_Z + z]}>
          <boxGeometry args={[3, 0.08, 4]} />
          <meshStandardMaterial color="#f4f1f6" roughness={0.9} />
        </mesh>
      ))}

      <Windsock x={westX + AIRSTRIP_LENGTH - 12} y={y} z={AIRSTRIP_Z + AIRSTRIP_WIDTH / 2 + 6} />
      <Hut x={westX + 26} y={y} z={AIRSTRIP_Z + AIRSTRIP_WIDTH / 2 + 14} />
    </group>
  );
}

function Windsock({ x, y, z }: { x: number; y: number; z: number }) {
  // Wind FROM 240 deg; the sock flies toward 60 deg bearing.
  const yaw = ((240 + 180) * Math.PI) / 180;
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 3.5, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.12, 7, 8]} />
        <meshStandardMaterial color="#4a4657" roughness={0.7} />
      </mesh>
      <group position={[0, 6.8, 0]} rotation={[0, yaw, 0]}>
        <mesh position={[1.6, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.55, 0.3, 3.2, 12, 1, true]} />
          <meshStandardMaterial color={SIGNAL_ORANGE} roughness={0.7} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

function Hut({ x, y, z }: { x: number; y: number; z: number }) {
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 1.6, 0]} castShadow receiveShadow>
        <boxGeometry args={[7, 3.2, 5.5]} />
        <meshStandardMaterial color="#8a7f6d" roughness={0.9} />
      </mesh>
      <mesh position={[0, 3.5, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[5.4, 1.8, 4]} />
        <meshStandardMaterial color="#4a4657" roughness={0.85} />
      </mesh>
    </group>
  );
}
