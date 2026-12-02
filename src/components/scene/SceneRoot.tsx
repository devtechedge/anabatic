"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { sunColor, sunDirection, sunIntensity } from "@/lib/soar/sun";
import { useSimStore } from "@/store";
import Airstrip from "./Airstrip";
import CameraRig from "./CameraRig";
import GateRing from "./GateRing";
import PerformanceGovernor from "./PerformanceGovernor";
import Cumulus from "./Cumulus";
import Sailplane from "./Sailplane";
import Scatter from "./Scatter";
import SimLoop from "./SimLoop";
import SkyDome from "./SkyDome";
import Terrain from "./Terrain";
import ThermalOverlay from "./ThermalOverlay";
import VarioAudio from "./VarioAudio";

/** Light sits far away; only its direction matters for a directional key. */
const SUN_DISTANCE = 5200;
/** Shadow map focuses on the glider, one 2048 px map (BRIEF.md section 4). */
const SHADOW_RADIUS = 260;

/**
 * Scene shell: amber height fog, shader sky, brief lighting driven by the
 * hour of day, shadows focused on the glider, the chunked range with its
 * scatter, the cumulus deck that marks thermals, the sailplane, the fixed
 * sim loop, and the four-mode camera rig.
 */
export default function SceneRoot() {
  return (
    <>
      <fogExp2 attach="fog" args={["#f4c69b", 0.00016]} />
      <SkyDome />
      <hemisphereLight args={["#7fa8d9", "#4a4657", 0.55]} />
      <SunLight />
      <Terrain />
      <Airstrip />
      <Scatter />
      <Cumulus />
      <GateRing />
      <ThermalOverlay />
      <Sailplane />
      <SimLoop />
      <CameraRig />
      <VarioAudio />
      <PerformanceGovernor />
    </>
  );
}

/**
 * Warm key light from BRIEF.md section 2 (#FFC98A at 3.0 for the golden
 * default), re-derived from the time of day so the slider moves sun
 * position, light colour and intensity together. One PCF 2048 shadow
 * map, camera bounds centred on the glider.
 */
function SunLight() {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);
  const hourOfDay = useSimStore((state) => state.hourOfDay);

  const direction = sunDirection(hourOfDay);
  const colour = sunColor(hourOfDay);
  const intensity = sunIntensity(hourOfDay);

  const color = new THREE.Color();
  color.setRGB(colour.r, colour.g, colour.b, THREE.SRGBColorSpace);

  useFrame(() => {
    const light = lightRef.current;
    const target = targetRef.current;
    if (!light || !target) return;
    const p = useSimStore.getState().flight?.position;
    const cx = p?.x ?? 0;
    const cy = p?.y ?? 0;
    const cz = p?.z ?? 0;
    target.position.set(cx, cy, cz);
    light.position.set(
      cx + direction.x * SUN_DISTANCE * 0.3,
      cy + direction.y * SUN_DISTANCE * 0.3,
      cz + direction.z * SUN_DISTANCE * 0.3,
    );
    light.target = target;
  });

  return (
    <>
      <directionalLight
        ref={lightRef}
        color={color}
        intensity={intensity}
        position={[direction.x * SUN_DISTANCE, direction.y * SUN_DISTANCE, direction.z * SUN_DISTANCE]}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={100}
        shadow-camera-far={SUN_DISTANCE * 0.9}
        shadow-camera-left={-SHADOW_RADIUS}
        shadow-camera-right={SHADOW_RADIUS}
        shadow-camera-top={SHADOW_RADIUS}
        shadow-camera-bottom={-SHADOW_RADIUS}
        shadow-bias={-0.0004}
      />
      <object3D ref={targetRef} />
    </>
  );
}
