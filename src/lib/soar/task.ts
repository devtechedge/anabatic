import {
  AIRSTRIP_LENGTH,
  AIRSTRIP_WIDTH,
  AIRSTRIP_X,
  AIRSTRIP_Z,
  COURSE,
  SPAWN,
} from "./constants";
import { hash2 } from "./noise";
import { clamp, type Vec3, v3 } from "./quat";
import { heightAt } from "./terrain";

export interface Gate {
  index: number;
  position: Vec3;
  radiusM: number;
}

export type TaskPhase = "gates" | "landing" | "complete" | "crashed";

export interface Touchdown {
  sinkMs: number;
  distanceM: number;
  onAirstrip: boolean;
  success: boolean;
}

export interface TaskState {
  gates: Gate[];
  nextGate: number;
  phase: TaskPhase;
  startedAtS: number;
  elapsedS: number;
  /** Altitude above sea level at the moment each gate was crossed. */
  gateAltimeters: number[];
  lowestGateAltitudeM: number;
  touchdown: Touchdown | null;
}

/**
 * Places the three 40 m gates on a seeded arc east of the range, then orders
 * them nearest-first from the spawn so the task flows toward the airstrip.
 * Gate height rides 150 m above whatever terrain sits below, so a seed can
 * never bury a ring in a mountain.
 */
export function buildGates(seed: number): Gate[] {
  const candidates: Gate[] = [];
  for (let i = 0; i < COURSE.gateCount; i += 1) {
    const jitterA = hash2(i, 17, seed + 3) - 0.5;
    const jitterR = hash2(i, 29, seed + 5) - 0.5;
    const angle = (-0.9 + i * 1.15 + jitterA * 0.5) * Math.PI;
    const radius = 1300 + jitterR * 1400;
    const x = Math.sin(angle) * radius;
    const z = -Math.cos(angle) * radius * 0.8;
    const groundY = heightAt(x, z, seed);
    candidates.push({
      index: i,
      position: v3(x, Math.max(groundY + 150, 1400), z),
      radiusM: COURSE.gateRadiusM,
    });
  }

  // Greedy nearest-first ordering from the spawn point.
  const ordered: Gate[] = [];
  const remaining = [...candidates];
  let cursor: Vec3 = v3(SPAWN.x, SPAWN.y, SPAWN.z);
  while (remaining.length > 0) {
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const g = remaining[i];
      if (!g) continue;
      const d = Math.hypot(g.position.x - cursor.x, g.position.y - cursor.y, g.position.z - cursor.z);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    const picked = remaining.splice(bestI, 1)[0];
    if (!picked) break;
    ordered.push(picked);
    cursor = picked.position;
  }
  return ordered.map((g, i) => ({ ...g, index: i }));
}

export function createTask(seed: number, startedAtS: number): TaskState {
  return {
    gates: buildGates(seed),
    nextGate: 0,
    phase: "gates",
    startedAtS,
    elapsedS: 0,
    gateAltimeters: [],
    lowestGateAltitudeM: Infinity,
    touchdown: null,
  };
}

/**
 * Swept-sphere test: did the segment from `from` to `to` pass within the
 * gate radius? Point tests miss a ring at 60 m/s across a 120 Hz step only
 * by luck; the segment test cannot tunnel.
 */
export function segmentGateHit(from: Vec3, to: Vec3, gate: Gate): boolean {
  const ex = to.x - from.x;
  const ey = to.y - from.y;
  const ez = to.z - from.z;
  const fx = from.x - gate.position.x;
  const fy = from.y - gate.position.y;
  const fz = from.z - gate.position.z;
  const a = ex * ex + ey * ey + ez * ez;
  if (a < 1e-9) {
    return Math.hypot(fx, fy, fz) <= gate.radiusM;
  }
  let t = -(fx * ex + fy * ey + fz * ez) / a;
  t = clamp(t, 0, 1);
  const dx = fx + ex * t;
  const dy = fy + ey * t;
  const dz = fz + ez * t;
  return Math.hypot(dx, dy, dz) <= gate.radiusM;
}

/**
 * Landing scorer from BRIEF.md section 6: touchdown below 2.5 m/s sink
 * within 60 m of the threshold counts as a success.
 */
export function scoreTouchdown(pos: Vec3, sinkMs: number): Touchdown {
  const halfLength = AIRSTRIP_LENGTH / 2;
  const halfWidth = AIRSTRIP_WIDTH / 2;
  const onAirstrip =
    Math.abs(pos.x - AIRSTRIP_X) <= halfLength + 30 && Math.abs(pos.z - AIRSTRIP_Z) <= halfWidth + 30;
  // Distance measured to the west threshold, where the run ends.
  const thresholdX = AIRSTRIP_X - halfLength;
  const distanceM = Math.hypot(pos.x - thresholdX, pos.z - AIRSTRIP_Z);
  return {
    sinkMs,
    distanceM,
    onAirstrip,
    success: onAirstrip && sinkMs <= COURSE.touchdownSinkMs && distanceM <= COURSE.touchdownRadiusM,
  };
}

/**
 * Advances the task state machine for one flight step. Returns a new state;
 * the previous state is never mutated.
 */
export function updateTask(
  task: TaskState,
  from: Vec3,
  to: Vec3,
  contact: boolean,
  contactSinkMs: number,
  nowS: number,
): TaskState {
  if (task.phase === "complete" || task.phase === "crashed") return task;

  const next = { ...task, elapsedS: nowS - task.startedAtS };

  if (contact) {
    const touchdown = scoreTouchdown(to, contactSinkMs);
    return {
      ...next,
      phase: touchdown.success ? "complete" : "crashed",
      touchdown,
    };
  }

  if (next.phase === "gates") {
    const gate = next.gates[next.nextGate];
    if (gate && segmentGateHit(from, to, gate)) {
      const altitudes = [...next.gateAltimeters, to.y];
      const lowest = Math.min(...altitudes);
      const passed = next.nextGate + 1;
      return {
        ...next,
        nextGate: passed,
        phase: passed >= next.gates.length ? "landing" : "gates",
        gateAltimeters: altitudes,
        lowestGateAltitudeM: lowest,
      };
    }
  }

  return next;
}

/** Elapsed time formatted as m:ss for the score card. */
export function formatElapsed(elapsedS: number): string {
  const total = Math.max(0, Math.floor(elapsedS));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
