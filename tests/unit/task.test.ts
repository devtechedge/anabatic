import { describe, expect, it } from "vitest";
import { COURSE } from "@/lib/soar/constants";
import { v3 } from "@/lib/soar/quat";
import {
  buildGates,
  createTask,
  formatElapsed,
  scoreTouchdown,
  segmentGateHit,
  updateTask,
} from "@/lib/soar/task";

const SEED = 24680;
const CENTRE = v3(0, 0, 0);

function gateAt(x: number, y: number, z: number) {
  return { index: 0, position: v3(x, y, z), radiusM: COURSE.gateRadiusM };
}

describe("gate pass geometry", () => {
  const gate = gateAt(0, 1000, 0);

  it("registers a segment straight through the ring", () => {
    expect(segmentGateHit(v3(0, 1000, -80), v3(0, 1000, 80), gate)).toBe(true);
  });

  it("registers an off-centre pass inside the 40 m radius", () => {
    expect(segmentGateHit(v3(30, 1010, -60), v3(30, 1010, 60), gate)).toBe(true);
  });

  it("rejects a pass outside the radius", () => {
    expect(segmentGateHit(v3(50, 1000, -60), v3(50, 1000, 60), gate)).toBe(false);
  });

  it("cannot tunnel: a long fast segment still hits", () => {
    expect(segmentGateHit(v3(0, 999, -300), v3(0, 1001, 300), gate)).toBe(true);
  });

  it("treats a point-inside start as a hit even with zero motion", () => {
    expect(segmentGateHit(v3(5, 1000, 5), v3(5, 1000, 5), gate)).toBe(true);
    expect(segmentGateHit(v3(90, 1000, 90), v3(90, 1000, 90), gate)).toBe(false);
  });
});

describe("landing scorer", () => {
  const thresholdX = -1150 - 210;

  it("accepts a soft touchdown close to the threshold", () => {
    const t = scoreTouchdown(v3(thresholdX + 15, 1650, 980), 2.0);
    expect(t.success).toBe(true);
    expect(t.onAirstrip).toBe(true);
    expect(t.distanceM).toBeLessThan(60);
  });

  it("rejects a hard touchdown over 2.5 m/s sink", () => {
    const t = scoreTouchdown(v3(thresholdX + 15, 1650, 980), 3.0);
    expect(t.success).toBe(false);
    expect(t.sinkMs).toBe(3.0);
  });

  it("rejects a landing beyond 60 m from the threshold", () => {
    const t = scoreTouchdown(v3(thresholdX + 80, 1650, 980), 1.5);
    expect(t.distanceM).toBeGreaterThan(60);
    expect(t.success).toBe(false);
  });

  it("rejects a touchdown off the strip entirely", () => {
    const t = scoreTouchdown(v3(500, 1650, -400), 1.0);
    expect(t.onAirstrip).toBe(false);
    expect(t.success).toBe(false);
  });
});

describe("task progression", () => {
  it("builds three gates deterministically, above the ground", () => {
    const a = buildGates(SEED);
    const b = buildGates(SEED);
    expect(a).toHaveLength(3);
    expect(a).toEqual(b);
    expect(a[0]?.radiusM).toBe(40);
    expect(buildGates(SEED + 1)).not.toEqual(a);
  });

  it("walks gates then landing, scoring a good touchdown", () => {
    let task = createTask(SEED, 10);
    expect(task.phase).toBe("gates");
    const gates = task.gates;

    const g0 = gates[0];
    const g1 = gates[1];
    const g2 = gates[2];
    if (!g0 || !g1 || !g2) throw new Error("missing gates");

    const from = v3(g0.position.x, g0.position.y, g0.position.z + 200);
    task = updateTask(task, from, g0.position, false, 0, 12);
    expect(task.nextGate).toBe(1);
    expect(task.gateAltimeters).toHaveLength(1);
    expect(task.lowestGateAltitudeM).toBeCloseTo(g0.position.y, 6);

    task = updateTask(task, g0.position, g1.position, false, 0, 20);
    expect(task.nextGate).toBe(2);

    task = updateTask(task, g1.position, g2.position, false, 0, 30);
    expect(task.phase).toBe("landing");
    expect(task.nextGate).toBe(3);

    const touchdownPos = v3(-1150 - 210 + 10, 1650, 980);
    task = updateTask(task, g2.position, touchdownPos, true, 1.8, 45);
    expect(task.phase).toBe("complete");
    expect(task.touchdown?.success).toBe(true);
    expect(task.touchdown?.sinkMs).toBe(1.8);
    expect(task.elapsedS).toBe(35);
  });

  it("crashes the run on a bad touchdown or a mountain strike", () => {
    let task = createTask(SEED, 0);
    const g0 = task.gates[0];
    if (!g0) throw new Error("missing gate");
    // Hard contact far from the strip without passing a gate.
    task = updateTask(task, v3(400, 1800, -200), v3(410, 1780, -210), true, 8.4, 5);
    expect(task.phase).toBe("crashed");
    expect(task.touchdown?.success).toBe(false);
    expect(task.touchdown?.sinkMs).toBe(8.4);
  });

  it("ignores motion after the run ends", () => {
    let task = createTask(SEED, 0);
    task = { ...task, phase: "crashed" };
    const next = updateTask(task, CENTRE, CENTRE, false, 0, 100);
    expect(next).toBe(task);
  });

  it("formats elapsed time for the score card", () => {
    expect(formatElapsed(65)).toBe("1:05");
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(599.9)).toBe("9:59");
  });
});
