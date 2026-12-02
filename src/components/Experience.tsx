"use client";

import { Canvas } from "@react-three/fiber";
import { Component, useState, type ReactNode } from "react";
import * as THREE from "three";
import { SPAWN } from "@/lib/soar/constants";
import KeyboardInput from "./flight/KeyboardInput";
import TouchControls from "./flight/TouchControls";
import Hud from "./hud/Hud";
import ControlsPanel from "./hud/ControlsPanel";
import ScoreCard from "./hud/ScoreCard";
import SelectionPanel from "./hud/SelectionPanel";
import LoadingOverlay from "./LoadingOverlay";
import SceneRoot from "./scene/SceneRoot";
import "./experience.css";

// First observation framing, mirrored into the Canvas camera prop so even
// the very first rendered frame is composed (the scene re-asserts it).
const CAMERA_POSITION: [number, number, number] = [
  SPAWN.x + 420,
  SPAWN.y + 180,
  SPAWN.z + 640,
];

/** DPR clamp from BRIEF.md section 8: 1.75 desktop, 1.25 below 768 px. */
function dprClamp(): [number, number] {
  const mobile = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  return mobile ? [1, 1.25] : [1, 1.75];
}

function hasWebgl2(): boolean {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

/** BRIEF.md section 9: static poster when WebGL2 does not exist. */
function WebGLPoster() {
  return (
    <div className="poster" role="alert" data-testid="webgl-poster">
      <p className="poster__title">ANABATIC</p>
      <p className="poster__text">
        This experience needs WebGL2, which this browser or device does not provide.
        Try an up-to-date browser with hardware acceleration enabled.
      </p>
    </div>
  );
}

/** BRIEF.md section 9: readable failure card with a reload button. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <div className="failure" role="alert" data-testid="scene-failure">
          <p className="failure__title">The scene could not start</p>
          <p className="failure__text">
            WebGL stopped responding while building the range. Reload to try again.
          </p>
          <button
            type="button"
            className="failure__button"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Client root: WebGL2 check, R3F Canvas, error boundary and the loading
 * overlay. Everything below the Canvas is presentation state from the store;
 * the simulation itself never renders here.
 */
export default function Experience() {
  const [webgl2] = useState(hasWebgl2);
  if (!webgl2) return <WebGLPoster />;

  return (
    <div className="experience" data-testid="experience">
      <div className="experience__stage">
        <SceneBoundary>
          <Canvas
            dpr={dprClamp()}
            gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
            camera={{ fov: 60, near: 1, far: 14000, position: CAMERA_POSITION }}
            onCreated={({ gl }) => {
              gl.toneMapping = THREE.ACESFilmicToneMapping;
              // Gentle golden-hour lift: keeps the amber key from clipping
              // while the CSS grade below adds the vignette.
              gl.toneMappingExposure = 1.06;
              // BRIEF.md section 4: PCF shadows, one 2048 px map on the key.
              gl.shadowMap.enabled = true;
              gl.shadowMap.type = THREE.PCFShadowMap;
            }}
          >
            <SceneRoot />
          </Canvas>
        </SceneBoundary>
      </div>
      <div className="experience__grade" aria-hidden="true" />
      <KeyboardInput />
      <Hud />
      <ScoreCard />
      <ControlsPanel />
      <SelectionPanel />
      <TouchControls />
      <LoadingOverlay />
    </div>
  );
}
