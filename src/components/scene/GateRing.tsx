"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useSimStore } from "@/store";

/** Briefed pulse: emissive orange at 0.8 Hz (BRIEF.md section 4). */
const PULSE_HZ = 0.8;
const SIGNAL_ORANGE = "#FF7A2F";

/**
 * The three 40 m gate rings (BRIEF.md section 6). Every ring pulses;
 * the next ring to clear glows brighter. Rebuilt from the seeded task.
 */
export default function GateRing() {
  const task = useSimStore((state) => state.task);

  const geometry = useMemo(() => new THREE.TorusGeometry(40, 1.4, 12, 48), []);

  // One material per ring so pulse strength can differ for the next gate.
  const materials = useMemo(
    () =>
      task.gates.map(
        () =>
          new THREE.MeshStandardMaterial({
            color: SIGNAL_ORANGE,
            emissive: SIGNAL_ORANGE,
            emissiveIntensity: 1,
            roughness: 0.4,
            metalness: 0.1,
          }),
      ),
    [task.gates],
  );

  useEffect(() => {
    return () => {
      for (const material of materials) material.dispose();
    };
  }, [materials]);

  const ringsRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const group = ringsRef.current;
    if (!group) return;
    const pulse = 0.55 + 0.45 * Math.sin(clock.elapsedTime * PULSE_HZ * Math.PI * 2);
    const nextGate = useSimStore.getState().task.nextGate;
    group.children.forEach((child, index) => {
      const mesh = child as THREE.Mesh;
      const material = mesh.material as THREE.MeshStandardMaterial;
      material.emissiveIntensity = pulse * (index === nextGate ? 1.6 : 0.7);
      mesh.scale.setScalar(index === nextGate ? 1 : 0.94);
    });
  });

  return (
    <group ref={ringsRef}>
      {task.gates.map((gate, index) => (
        <mesh
          key={gate.index}
          geometry={geometry}
          material={materials[index]}
          position={[gate.position.x, gate.position.y, gate.position.z]}
          rotation={[0, Math.PI / 2, 0]}
        />
      ))}
    </group>
  );
}
