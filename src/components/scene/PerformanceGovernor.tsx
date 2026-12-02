"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { useSimStore } from "@/store";

/**
 * Adaptive performance governor, BRIEF.md section 8. Rolling 60-frame
 * average below 45 fps for 2 s steps down one level; recovers one level
 * after 15 s above 55 fps. Ladder: DPR through 1.75, 1.4, 1.1, 0.9, then
 * shadow map 2048, 1024, off. Hard ceilings stay; nothing here blocks
 * interactivity.
 */

const FRAME_WINDOW = 60;
const DEGRADE_FPS = 45;
const DEGRADE_HOLD_S = 2;
const RECOVER_FPS = 55;
const RECOVER_HOLD_S = 15;

interface Level {
  dpr: number;
  shadowMapSize: number; // 0 = shadows off
}

function dprSteps(baseDpr: number): number[] {
  const steps = [baseDpr, 1.4, 1.1, 0.9].filter((v, i, a) => v <= baseDpr + 0.001 && a.indexOf(v) === i);
  return steps.sort((a, b) => b - a);
}

export default function PerformanceGovernor() {
  const setDpr = useThree((state) => state.setDpr);
  const gl = useThree((state) => state.gl);
  const setPerfStats = useSimStore((state) => state.setPerfStats);
  const scene = useThree((state) => state.scene);

  const frameTimes = useRef<number[]>([]);
  const levelRef = useRef(0);
  const belowSinceRef = useRef<number | null>(null);
  const aboveSinceRef = useRef<number | null>(null);
  const levelsRef = useRef<Level[] | null>(null);
  const shadowSizeRef = useRef(2048);
  const lastPublishRef = useRef(0);
  const forcedRef = useRef(false);

  const baseDpr = typeof window !== "undefined" && window.innerWidth < 768 ? 1.25 : 1.75;

  const ensureLevels = (): Level[] => {
    if (levelsRef.current) return levelsRef.current;
    const dprs = dprSteps(baseDpr);
    const last = dprs[dprs.length - 1] ?? 0.9;
    const levels: Level[] = dprs.map((dpr) => ({ dpr, shadowMapSize: 2048 }));
    levels.push({ dpr: last, shadowMapSize: 1024 });
    levels.push({ dpr: last, shadowMapSize: 0 });
    levelsRef.current = levels;
    return levels;
  };

  const applyLevel = (level: number) => {
    const levels = ensureLevels();
    const clamped = Math.min(Math.max(level, 0), levels.length - 1);
    levelRef.current = clamped;
    const cfg = levels[clamped];
    if (!cfg) return;
    setDpr(cfg.dpr);
    shadowSizeRef.current = cfg.shadowMapSize;
    gl.shadowMap.enabled = cfg.shadowMapSize > 0;
    scene.traverse((object) => {
      if (object instanceof THREE.DirectionalLight) {
        if (cfg.shadowMapSize > 0) {
          object.castShadow = true;
          object.shadow.mapSize.width = cfg.shadowMapSize;
          object.shadow.mapSize.height = cfg.shadowMapSize;
          // Force shadow map re-creation at the new size.
          if (object.shadow.map) {
            object.shadow.map.dispose();
            object.shadow.map = null;
          }
        } else {
          object.castShadow = false;
        }
      }
    });
  };

  useFrame((_state, delta) => {
    const times = frameTimes.current;
    times.push(delta);
    if (times.length > FRAME_WINDOW) times.shift();
    if (times.length < 20) return;

    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const fps = 1 / Math.max(avg, 1e-4);
    const now = _state.clock.elapsedTime;
    const levels = ensureLevels();

    // QA dev flag (BRIEF.md section 14): ?gov=force steps straight to the
    // bottom of the ladder once, so stepping down is observable.
    if (!forcedRef.current && typeof window !== "undefined" && window.location.search.includes("gov=force")) {
      forcedRef.current = true;
      applyLevel(levels.length - 1);
    }

    // Publish live renderer stats ~2 Hz for honest performance readouts.
    if (now - lastPublishRef.current >= 0.5) {
      lastPublishRef.current = now;
      const render = gl.info.render;
      const stats = {
        fps: Math.round(fps),
        drawCalls: render.calls,
        triangles: render.triangles,
        dpr: Math.round(gl.getPixelRatio() * 100) / 100,
        shadowMapSize: shadowSizeRef.current,
        governorLevel: levelRef.current,
      };
      setPerfStats(stats);
      // QA hook (no decorative UI): exposed readout for honest perf checks.
      (window as unknown as { __perf?: typeof stats }).__perf = stats;
    }

    if (fps < DEGRADE_FPS) {
      aboveSinceRef.current = null;
      if (belowSinceRef.current === null) belowSinceRef.current = now;
      if (now - belowSinceRef.current >= DEGRADE_HOLD_S && levelRef.current < levels.length - 1) {
        applyLevel(levelRef.current + 1);
        belowSinceRef.current = now;
      }
    } else if (fps > RECOVER_FPS) {
      belowSinceRef.current = null;
      if (aboveSinceRef.current === null) aboveSinceRef.current = now;
      if (now - aboveSinceRef.current >= RECOVER_HOLD_S && levelRef.current > 0) {
        applyLevel(levelRef.current - 1);
        aboveSinceRef.current = now;
      }
    } else {
      belowSinceRef.current = null;
      aboveSinceRef.current = null;
    }
  });

  return null;
}
