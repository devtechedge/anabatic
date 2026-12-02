"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { AIRSTRIP_ELEVATION, AIRSTRIP_X, AIRSTRIP_Z, SPAWN } from "@/lib/soar/constants";
import Scatter from "./Scatter";
import Terrain from "./Terrain";

// Golden-hour sun from BRIEF.md section 2: 15 degrees above the
// west-south-west horizon, the same quadrant the default wind blows from.
const SUN_DISTANCE = 5200;
const SUN_AZIMUTH_DEG = 245;
const SUN_ELEVATION_DEG = 15;

// Observation position for the first milestone: behind and above the spawn,
// aimed across the airstrip plateau at the range. M5 replaces this with the
// four-mode camera rig.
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

function sunPosition(): [number, number, number] {
  const azimuth = (SUN_AZIMUTH_DEG * Math.PI) / 180;
  const elevation = (SUN_ELEVATION_DEG * Math.PI) / 180;
  const horizontal = Math.cos(elevation) * SUN_DISTANCE;
  // Bearing convention: 0 degrees is north (-z), 90 degrees east (+x).
  return [Math.sin(azimuth) * horizontal, Math.sin(elevation) * SUN_DISTANCE, -Math.cos(azimuth) * horizontal];
}

/**
 * Scene shell: brief lighting and fog, the chunked terrain, and the
 * milestone observation camera. The sky dome and cloud layers arrive with
 * M3; until then the stage gradient behind the transparent canvas plays
 * the horizon, and the exponential fog dissolves ridges into it.
 */
export default function SceneRoot() {
  return (
    <>
      <fogExp2 attach="fog" args={["#f4c69b", 0.00016]} />
      <hemisphereLight args={["#7fa8d9", "#4a4657", 0.55]} />
      <directionalLight color="#ffc98a" intensity={3} position={sunPosition()} />
      <Terrain />
      <Scatter />
      <ObservationCamera />
    </>
  );
}

function ObservationCamera() {
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    camera.position.set(...VIEW_POSITION);
    camera.lookAt(...VIEW_TARGET);
  }, [camera]);
  return null;
}
