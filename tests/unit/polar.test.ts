import { describe, expect, it } from "vitest";
import { GRAVITY } from "@/lib/soar/constants";
import {
  bestGlideSpeedMs,
  controlAuthority,
  glideRatio,
  minSinkSpeedMs,
  polarDragN,
  polarSinkFromKmh,
  polarSinkMs,
  stallSeverity,
} from "@/lib/soar/polar";

describe("polar curve", () => {
  it("sinks 0.40 m/s at the briefed 52 km/h minimum", () => {
    expect(polarSinkFromKmh(52)).toBeCloseTo(0.4, 6);
    expect(polarSinkMs(52 / 3.6)).toBeCloseTo(0.4, 6);
  });

  it("delivers 37:1 at best glide, 54 km/h", () => {
    const ratio = glideRatio(54 / 3.6);
    expect(ratio).toBeGreaterThanOrEqual(36.5);
    expect(ratio).toBeLessThanOrEqual(37.5);
    // And the analytic best-glide speed sits on that same point.
    expect(bestGlideSpeedMs() * 3.6).toBeGreaterThan(54);
    expect(bestGlideSpeedMs() * 3.6).toBeLessThan(55);
    expect(glideRatio(bestGlideSpeedMs())).toBeCloseTo(37, 0);
  });

  it("sinks faster away from min sink on both sides", () => {
    expect(polarSinkFromKmh(30)).toBeGreaterThan(0.4);
    expect(polarSinkFromKmh(120)).toBeGreaterThan(0.4);
    expect(polarSinkFromKmh(45)).toBeLessThan(polarSinkFromKmh(30));
  });

  it("has an airspeed of minimum sink at 52 km/h", () => {
    expect(minSinkSpeedMs() * 3.6).toBeCloseTo(52, 6);
    const here = polarSinkMs(minSinkSpeedMs());
    expect(polarSinkMs(minSinkSpeedMs() - 1)).toBeGreaterThan(here);
    expect(polarSinkMs(minSinkSpeedMs() + 1)).toBeGreaterThan(here);
  });

  it("derives drag that reproduces the polar in a steady glide", () => {
    const v = 54 / 3.6;
    const drag = polarDragN(v, 350, GRAVITY, 1);
    // L/D = 37 means drag is weight / 37.
    const expected = (350 * GRAVITY) / 37;
    expect(drag).toBeGreaterThan(expected * 0.95);
    expect(drag).toBeLessThan(expected * 1.05);
  });
});

describe("stall helpers", () => {
  it("is clean below 14 deg AoA and fully stalled past 18 deg", () => {
    expect(stallSeverity((10 * Math.PI) / 180)).toBe(0);
    expect(stallSeverity((14 * Math.PI) / 180)).toBe(0);
    expect(stallSeverity((16 * Math.PI) / 180)).toBeCloseTo(0.5, 1);
    expect(stallSeverity((18 * Math.PI) / 180)).toBe(1);
    expect(stallSeverity((25 * Math.PI) / 180)).toBe(1);
  });

  it("keeps full control authority until the spin threshold", () => {
    expect(controlAuthority((14 * Math.PI) / 180)).toBe(1);
    expect(controlAuthority((17.9 * Math.PI) / 180)).toBe(1);
    expect(controlAuthority((21 * Math.PI) / 180)).toBeCloseTo(0.5, 1);
    expect(controlAuthority((30 * Math.PI) / 180)).toBe(0.15);
  });
});
