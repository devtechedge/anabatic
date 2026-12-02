"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { qRotate, v3 } from "@/lib/soar/quat";
import { useSimStore } from "@/store";

/**
 * Procedural 15 m sailplane (BRIEF.md section 3): nose -Z, up +Y, 15 m
 * span, tinted canopy, signal-orange accents, control surfaces that
 * visibly deflect with pilot input.
 */
const SPAN_M = 15;
const CHORD_M = 1.1;
const SIGNAL_ORANGE = "#FF7A2F";

export default function Sailplane() {
  const groupRef = useRef<THREE.Group>(null);
  const leftAileronRef = useRef<THREE.Mesh>(null);
  const rightAileronRef = useRef<THREE.Mesh>(null);
  const elevatorRef = useRef<THREE.Mesh>(null);
  const rudderRef = useRef<THREE.Mesh>(null);
  const leftSpoilerRef = useRef<THREE.Mesh>(null);
  const rightSpoilerRef = useRef<THREE.Mesh>(null);

  const hidden = useSimStore((state) => state.cameraMode === "cockpit");

  const bodyMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#f2f4f7", roughness: 0.55, metalness: 0.05 }),
    [],
  );
  const accentMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: SIGNAL_ORANGE, roughness: 0.5, metalness: 0.05 }),
    [],
  );
  const canopyMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#8fc9ff",
        roughness: 0.1,
        metalness: 0,
        transparent: true,
        opacity: 0.72,
      }),
    [],
  );

  useFrame(() => {
    const { flight, controls } = useSimStore.getState();
    const group = groupRef.current;
    if (!group) return;

    if (flight) {
      group.position.set(flight.position.x, flight.position.y, flight.position.z);
      group.quaternion.set(
        flight.orientation.x,
        flight.orientation.y,
        flight.orientation.z,
        flight.orientation.w,
      );
    }

    const pitch = controls.pitch;
    const roll = controls.roll;
    const yaw = controls.yaw;
    const brake = controls.airbrake;

    if (leftAileronRef.current) leftAileronRef.current.rotation.x = roll * 0.35;
    if (rightAileronRef.current) rightAileronRef.current.rotation.x = -roll * 0.35;
    if (elevatorRef.current) elevatorRef.current.rotation.x = -pitch * 0.4;
    if (rudderRef.current) rudderRef.current.rotation.y = yaw * 0.45;
    // Spoilers: kill-spin airbrakes, visibly deploy on both wings.
    const spoiler = brake ? 0.55 : 0;
    if (leftSpoilerRef.current) leftSpoilerRef.current.rotation.x = spoiler;
    if (rightSpoilerRef.current) rightSpoilerRef.current.rotation.x = spoiler;
  });

  return (
    <group
      ref={groupRef}
      visible={!hidden}
      onClick={(event) => {
        event.stopPropagation();
        useSimStore.getState().setSelection("glider");
      }}
    >
      {/* Fuselage */}
      <mesh material={bodyMaterial} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.34, 0.16, 8.2, 12]} />
      </mesh>
      {/* Nose cone */}
      <mesh material={accentMaterial} position={[0, 0, -4.3]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
        <coneGeometry args={[0.34, 0.9, 12]} />
      </mesh>
      {/* Canopy */}
      <mesh material={canopyMaterial} position={[0, 0.42, -1.15]} scale={[0.55, 0.5, 1.5]}>
        <sphereGeometry args={[0.55, 14, 10]} />
      </mesh>
      {/* Wing halves at dihedral; trailing-edge ailerons at the tips. */}
      <mesh material={bodyMaterial} position={[SPAN_M / 4, 0.62, 0]} rotation={[0, 0, 0.07]} castShadow>
        <boxGeometry args={[SPAN_M / 2, 0.09, CHORD_M]} />
      </mesh>
      <mesh material={bodyMaterial} position={[-SPAN_M / 4, 0.62, 0]} rotation={[0, 0, -0.07]} castShadow>
        <boxGeometry args={[SPAN_M / 2, 0.09, CHORD_M]} />
      </mesh>
      {/* Spoilers on top of each wing, deploy with airbrake. */}
      <mesh ref={leftSpoilerRef} material={accentMaterial} position={[SPAN_M * 0.28, 0.7, 0.1]}>
        <boxGeometry args={[1.6, 0.04, 0.5]} />
      </mesh>
      <mesh ref={rightSpoilerRef} material={accentMaterial} position={[-SPAN_M * 0.28, 0.7, 0.1]}>
        <boxGeometry args={[1.6, 0.04, 0.5]} />
      </mesh>
      {/* Ailerons, hinged at the wingtip trailing edge. */}
      <group position={[SPAN_M / 2 - 0.9, 0.66, CHORD_M / 2 - 0.14]}>
        <mesh ref={rightAileronRef} material={bodyMaterial} position={[-0.55, 0, 0.14]}>
          <boxGeometry args={[1.1, 0.06, 0.28]} />
        </mesh>
      </group>
      <group position={[-SPAN_M / 2 + 0.9, 0.66, CHORD_M / 2 - 0.14]}>
        <mesh ref={leftAileronRef} material={bodyMaterial} position={[0.55, 0, 0.14]}>
          <boxGeometry args={[1.1, 0.06, 0.28]} />
        </mesh>
      </group>
      {/* Horizontal tail + elevator. */}
      <mesh material={bodyMaterial} position={[0, 0.5, 3.95]} castShadow>
        <boxGeometry args={[4.6, 0.08, 0.8]} />
      </mesh>
      <group position={[0, 0.52, 4.25]}>
        <mesh ref={elevatorRef} material={bodyMaterial} position={[0, 0, 0.16]}>
          <boxGeometry args={[4.5, 0.05, 0.32]} />
        </mesh>
      </group>
      {/* Vertical fin + rudder. */}
      <mesh material={bodyMaterial} position={[0, 0.95, 3.95]} castShadow>
        <boxGeometry args={[0.08, 0.85, 0.8]} />
      </mesh>
      <group position={[0, 0.95, 4.25]}>
        <mesh ref={rudderRef} material={accentMaterial} position={[0, 0, 0.14]}>
          <boxGeometry args={[0.05, 0.8, 0.28]} />
        </mesh>
      </group>
    </group>
  );
}

/** Helper for consumers that need world nose direction. */
export function noseVector(orientation: { x: number; y: number; z: number; w: number }) {
  return qRotate(orientation, v3(0, 0, -1));
}
