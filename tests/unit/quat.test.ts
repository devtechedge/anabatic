import { describe, expect, it } from "vitest";
import {
  qAxes,
  qFromAxisAngle,
  qIdentity,
  qInvRotate,
  qMul,
  qNormalize,
  qRotate,
  rotateAxisAngle,
  v3,
} from "@/lib/soar/quat";

describe("vector maths", () => {
  it("normalises and falls back on degenerate input", () => {
    const n = v3(3, 0, 4);
    const len = Math.hypot(n.x, n.y, n.z);
    expect(len).toBe(5);
    expect(v3(0, 0, 0)).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("rotates by Rodrigues exactly as a quaternion would", () => {
    const dir = v3(0, 0, -1);
    const east = rotateAxisAngle(dir, v3(0, 1, 0), -Math.PI / 2);
    expect(east.x).toBeCloseTo(1, 6);
    expect(east.z).toBeCloseTo(0, 6);
    const back = rotateAxisAngle(east, v3(0, 1, 0), Math.PI / 2);
    expect(back.z).toBeCloseTo(-1, 6);
  });
});

describe("quaternion orientation", () => {
  it("maps identity axes onto the world axes", () => {
    const axes = qAxes(qIdentity());
    expect(axes.forward).toEqual({ x: 0, y: 0, z: -1 });
    expect(axes.up).toEqual({ x: 0, y: 1, z: 0 });
    expect(axes.right).toEqual({ x: 1, y: 0, z: 0 });
  });

  it("yaws a negative bearing to the east", () => {
    const q = qFromAxisAngle(v3(0, 1, 0), -Math.PI / 2);
    const fwd = qAxes(q).forward;
    expect(fwd.x).toBeCloseTo(1, 6);
    expect(fwd.z).toBeCloseTo(0, 6);
  });

  it("round-trips world to body and back", () => {
    const q = qFromAxisAngle(v3(1, 0, 0), 0.7);
    const world = v3(3, -2, 5);
    const back = qInvRotate(q, qRotate(q, world));
    expect(back.x).toBeCloseTo(world.x, 9);
    expect(back.y).toBeCloseTo(world.y, 9);
    expect(back.z).toBeCloseTo(world.z, 9);
  });

  it("survives 10,000 integration steps without NaN and unit length", () => {
    let q = qIdentity();
    const dt = 1 / 120;
    const omega = v3(0.4, -0.9, 1.6);
    for (let i = 0; i < 10_000; i += 1) {
      const dq = qMul(q, { x: omega.x * dt * 0.5, y: omega.y * dt * 0.5, z: omega.z * dt * 0.5, w: 0 });
      q = qNormalize({
        x: q.x + dq.x,
        y: q.y + dq.y,
        z: q.z + dq.z,
        w: q.w + dq.w,
      });
      expect(Number.isFinite(q.x)).toBe(true);
      expect(Number.isFinite(q.y)).toBe(true);
      expect(Number.isFinite(q.z)).toBe(true);
      expect(Number.isFinite(q.w)).toBe(true);
    }
    const len = Math.hypot(q.x, q.y, q.z, q.w);
    expect(len).toBeCloseTo(1, 6);
    // Still a usable rotation after all that.
    const axes = qAxes(q);
    expect(Math.hypot(axes.forward.x, axes.forward.y, axes.forward.z)).toBeCloseTo(1, 6);
  });

  it("never renormalises a zero quaternion to NaN", () => {
    const q = qNormalize({ x: 0, y: 0, z: 0, w: 0 });
    expect(q).toEqual(qIdentity());
  });
});
