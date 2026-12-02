"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { THERMALS } from "@/lib/soar/constants";
import { heightAt } from "@/lib/soar/terrain";
import { useSimStore } from "@/store";

/**
 * T key thermal overlay (BRIEF.md section 6): translucent cones marking
 * every seeded updraft column, base on the terrain, capped at the
 * inversion. Height reflects nothing physical; it marks where lift is.
 */
export default function ThermalOverlay() {
  const visible = useSimStore((state) => state.thermalOverlay);
  const thermals = useSimStore((state) => state.thermals);
  const seed = useSimStore((state) => state.seed);

  const geometry = useMemo(() => new THREE.ConeGeometry(1, 1, 20, 1, true), []);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#8fe3a4",
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  if (!visible) return null;

  return (
    <group>
      {thermals.map((thermal, index) => {
        const baseY = heightAt(thermal.x, thermal.z, seed);
        const height = Math.max(THERMALS.inversionM - baseY, 100);
        const radius = thermal.radiusM;
        return (
          <mesh
            key={index}
            geometry={geometry}
            material={material}
            position={[thermal.x, baseY + height / 2, thermal.z]}
            scale={[radius, height, radius]}
          />
        );
      })}
    </group>
  );
}
