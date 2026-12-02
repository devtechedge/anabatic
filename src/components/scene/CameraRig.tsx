"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { qRotate, v3, type Vec3 } from "@/lib/soar/quat";
import { useSimStore } from "@/store";

/**
 * Four camera modes, BRIEF.md section 6. Chase: 14 m spring arm, 4 m
 * above, damped. Cockpit: FOV 65. Wing: FOV 70. Free: damped drei
 * OrbitControls, 5 to 500 m. Mouse wheel zooms in every mode.
 */

// Briefed chase geometry.
const CHASE_ARM_M = 14;
const CHASE_HEIGHT_M = 4;
const CHASE_DAMPING = 4.5;

// Wheel zoom range for the non-orbit modes (camera.zoom multiplier).
const ZOOM_MIN = 0.45;
const ZOOM_MAX = 2.8;

const FORWARD = v3(0, 0, -1);
const UP = v3(0, 1, 0);
const RIGHT = v3(1, 0, 0);

const tmpTarget = new THREE.Vector3();

export default function CameraRig() {
  const camera = useThree((state) => state.camera);
  const domElement = useThree((state) => state.gl.domElement);
  const cameraMode = useSimStore((state) => state.cameraMode);

  const smoothPos = useRef(new THREE.Vector3());
  const smoothTarget = useRef(new THREE.Vector3());
  const zoomRef = useRef(1);
  const initialisedRef = useRef(false);

  // Mouse wheel zooms in every mode; free mode lets OrbitControls have it.
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (useSimStore.getState().cameraMode === "free") return;
      event.preventDefault();
      const next = zoomRef.current * (event.deltaY < 0 ? 1.12 : 1 / 1.12);
      zoomRef.current = Math.min(Math.max(next, ZOOM_MIN), ZOOM_MAX);
    };
    domElement.addEventListener("wheel", onWheel, { passive: false });
    return () => domElement.removeEventListener("wheel", onWheel);
  }, [domElement]);

  useFrame((_state, delta) => {
    const mode = useSimStore.getState().cameraMode;
    const flight = useSimStore.getState().flight;
    if (mode === "free") {
      applyFov(camera, 50);
      return;
    }
    if (!flight) return;

    const orientation = flight.orientation;
    const forward = qRotate(orientation, FORWARD);
    const up = qRotate(orientation, UP);
    const right = qRotate(orientation, RIGHT);
    const p = flight.position;

    const damping = 1 - Math.exp(-CHASE_DAMPING * Math.min(delta, 0.1));

    if (mode === "cockpit") {
      // Eye just inside the nose; nose direction is the look direction.
      const eye = v3(p.x + up.x * 0.55 + forward.x * 1.45, p.y + up.y * 0.55 + forward.y * 1.45 + 0.1, p.z + up.z * 0.55 + forward.z * 1.45);
      camera.position.set(eye.x, eye.y, eye.z);
      camera.quaternion.set(orientation.x, orientation.y, orientation.z, orientation.w);
      // Briefed FOV 65; wheel zoom narrows or widens it.
      applyFov(camera, 65 / zoomRef.current);
      return;
    }

    let wantedPos: Vec3;
    let wantedTarget: Vec3;

    if (mode === "wing") {
      // Low perspective from the right wing looking at the nose.
      wantedPos = v3(
        p.x + right.x * 9 + up.x * 0.55,
        p.y + right.y * 9 + up.y * 0.55,
        p.z + right.z * 9 + up.z * 0.55,
      );
      wantedTarget = v3(
        p.x + forward.x * 4 + up.x * 0.4,
        p.y + forward.y * 4 + up.y * 0.4,
        p.z + forward.z * 4 + up.z * 0.4,
      );
      applyFov(camera, 70 / zoomRef.current);
    } else {
      // Chase: spring arm behind and above, damped.
      const arm = CHASE_ARM_M * zoomRef.current;
      wantedPos = v3(
        p.x - forward.x * arm + up.x * CHASE_HEIGHT_M,
        p.y - forward.y * arm + up.y * CHASE_HEIGHT_M,
        p.z - forward.z * arm + up.z * CHASE_HEIGHT_M,
      );
      wantedTarget = v3(
        p.x + forward.x * 6 + up.x * 1.5,
        p.y + forward.y * 6 + up.y * 1.5 + 1.2,
        p.z + forward.z * 6 + up.z * 1.5,
      );
      applyFov(camera, 50);
    }

    if (!initialisedRef.current) {
      smoothPos.current.set(wantedPos.x, wantedPos.y, wantedPos.z);
      smoothTarget.current.set(wantedTarget.x, wantedTarget.y, wantedTarget.z);
      initialisedRef.current = true;
    } else {
      smoothPos.current.lerp(tmpTarget.set(wantedPos.x, wantedPos.y, wantedPos.z), damping);
      smoothTarget.current.lerp(tmpTarget.set(wantedTarget.x, wantedTarget.y, wantedTarget.z), damping);
    }

    camera.position.copy(smoothPos.current);
    camera.lookAt(smoothTarget.current);
  });

  if (cameraMode === "free") {
    return (
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={5}
        maxDistance={500}
      />
    );
  }

  return null;
}

function applyFov(camera: THREE.Camera, fov: number): void {
  if (camera instanceof THREE.PerspectiveCamera) {
    const clamped = Math.min(Math.max(fov, 25), 110);
    if (Math.abs(camera.fov - clamped) > 0.01) {
      camera.fov = clamped;
      camera.updateProjectionMatrix();
    }
  }
}
