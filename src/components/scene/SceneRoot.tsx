"use client";

import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import * as THREE from "three";
import { AIRSTRIP_ELEVATION, AIRSTRIP_X, AIRSTRIP_Z, SPAWN } from "@/lib/soar/constants";
import { sunColor, sunDirection, sunIntensity } from "@/lib/soar/sun";
import { useSimStore } from "@/store";
import Cumulus from "./Cumulus";
import Scatter from "./Scatter";
import SkyDome from "./SkyDome";
import Terrain from "./Terrain";

/** Light sits far away; only its direction matters for a directional key. */
const SUN_DISTANCE = 5200;

// Observation position for the milestone render: behind and above the
// spawn, aimed across the airstrip plateau at the range. M5 replaces this
// with the four-mode camera rig.
const VIEW_POSITION: [number, number, number] = [
  SPAWN.x + 420,
  SPAWN.y + 180,
  SPAWN.z + 640,
];
const VIEW_TARGET: [number, number, number] = [
  AIRSTRIP_X,
  AIRSTRIP_ELEVATION + 40,
  AIRSTRIP_Z,
];

/**
 * Scene shell: amber height fog, shader sky, brief lighting driven by the
 * hour of day, the chunked range with its scatter, and the cumulus deck
 * that marks the thermals.
 */
export default function SceneRoot() {
  return (
    <>
      <fogExp2 attach="fog" args={["#f4c69b", 0.00016]} />
      <SkyDome />
      <hemisphereLight args={["#7fa8d9", "#4a4657", 0.55]} />
      <SunLight />
      <Terrain />
      <Scatter />
      <Cumulus />
      <ObservationCamera />
    </>
  );
}

/**
 * Warm key light from BRIEF.md section 2 (#FFC98A at 3.0 for the golden
 * default), re-derived from the time of day so the slider moves sun
 * position, light colour and intensity together.
 */
function SunLight() {
  const hourOfDay = useSimStore((state) => state.hourOfDay);
  const direction = sunDirection(hourOfDay);
  const colour = sunColor(hourOfDay);
  const intensity = sunIntensity(hourOfDay);

  const color = new THREE.Color();
  color.setRGB(colour.r, colour.g, colour.b, THREE.SRGBColorSpace);
  const position: [number, number, number] = [
    direction.x * SUN_DISTANCE,
    direction.y * SUN_DISTANCE,
    direction.z * SUN_DISTANCE,
  ];

  return <directionalLight color={color} intensity={intensity} position={position} />;
}

function ObservationCamera() {
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    camera.position.set(...VIEW_POSITION);
    camera.lookAt(...VIEW_TARGET);
  }, [camera]);
  return null;
}
