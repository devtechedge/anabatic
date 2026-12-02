import { describe, expect, it } from "vitest";
import { THERMALS } from "@/lib/soar/constants";
import {
  buildThermals,
  ridgeLiftMs,
  thermalRiseMs,
  thermalTimeScale,
  updraftMs,
  windwardSlope,
} from "@/lib/soar/thermals";
import { v3 } from "@/lib/soar/quat";
import { heightAt } from "@/lib/soar/terrain";
import { windVector } from "@/lib/soar/wind";

const SEED = 424242;

describe("thermal field", () => {
  it("builds 14 seeded columns inside the briefed strength and radius bands", () => {
    const thermals = buildThermals(SEED);
    expect(thermals).toHaveLength(THERMALS.count);
    for (const t of thermals) {
      expect(t.strengthMs).toBeGreaterThanOrEqual(THERMALS.minStrengthMs);
      expect(t.strengthMs).toBeLessThanOrEqual(THERMALS.maxStrengthMs);
      expect(t.radiusM).toBeGreaterThanOrEqual(THERMALS.minRadiusM);
      expect(t.radiusM).toBeLessThanOrEqual(THERMALS.maxRadiusM);
    }
  });

  it("is deterministic per seed and differs across seeds", () => {
    expect(buildThermals(SEED)).toEqual(buildThermals(SEED));
    expect(buildThermals(SEED)).not.toEqual(buildThermals(SEED + 1));
  });

  it("peaks in the core and falls off radially as a Gaussian", () => {
    const t = buildThermals(SEED)[0];
    if (!t) throw new Error("no thermals");
    const core = v3(t.x, 500, t.z);
    const edge = v3(t.x + t.radiusM, 500, t.z);
    const far = v3(t.x + t.radiusM * 3, 500, t.z);
    const riseCore = thermalRiseMs(t, core, v3(0, 0, 0), 14);
    const riseEdge = thermalRiseMs(t, edge, v3(0, 0, 0), 14);
    const riseFar = thermalRiseMs(t, far, v3(0, 0, 0), 14);
    expect(riseCore).toBeGreaterThan(riseEdge);
    expect(riseEdge).toBeGreaterThan(riseFar);
    expect(riseFar).toBeLessThan(0.05);
    // One sigma out is e^-0.5 of the core.
    expect(riseEdge / riseCore).toBeCloseTo(Math.exp(-0.5), 2);
  });

  it("caps at the 2,500 m inversion and is zero at the ground", () => {
    const t = buildThermals(SEED)[0];
    if (!t) throw new Error("no thermals");
    const pos = v3(t.x, 0, t.z);
    expect(thermalRiseMs(t, pos, v3(0, 0, 0), 14)).toBe(0);
    const capped = thermalRiseMs(t, v3(t.x, THERMALS.inversionM + 250, t.z), v3(0, 0, 0), 14);
    expect(capped).toBe(0);
    const below = thermalRiseMs(t, v3(t.x, THERMALS.inversionM - 400, t.z), v3(0, 0, 0), 14);
    expect(below).toBeGreaterThan(capped);
    const half = thermalRiseMs(t, v3(t.x, THERMALS.inversionM + 100, t.z), v3(0, 0, 0), 14);
    expect(half).toBeGreaterThanOrEqual(0);
    expect(half).toBeLessThan(below);
  });

  it("scales with time of day, peaking at 14:00", () => {
    expect(thermalTimeScale(14)).toBeCloseTo(1, 6);
    expect(thermalTimeScale(6)).toBeCloseTo(0.35, 6);
    expect(thermalTimeScale(18)).toBeCloseTo(0.35, 6);
    expect(thermalTimeScale(10)).toBeGreaterThan(thermalTimeScale(7));
    expect(thermalTimeScale(16)).toBeGreaterThan(thermalTimeScale(17.5));
  });

  it("produces measurable climb inside a core through the full airmass", () => {
    const thermals = buildThermals(SEED);
    // Pick a thermal standing on low ground so 350 m up stays under the cap.
    const t = thermals.find((c) => heightAt(c.x, c.z, SEED) < 1750);
    if (!t) throw new Error("no low thermal");
    const pos = v3(t.x, heightAt(t.x, t.z, SEED) + 350, t.z);
    const rise = updraftMs(thermals, pos, 4, 14, SEED, 0);
    expect(rise).toBeGreaterThan(1.0);
  });
});

describe("ridge lift", () => {
  const wind = windVector(1500, 6);

  it("is inactive below the briefed 3 m/s threshold", () => {
    const pos = v3(0, 1500, 0);
    expect(ridgeLiftMs(pos, 2.9, wind, SEED)).toBe(0);
  });

  it("lifts only where the slope faces the wind", () => {
    const slope = windwardSlope(v3(0, 1500, 0), wind, SEED);
    expect(slope).toBeGreaterThanOrEqual(-1);
    expect(slope).toBeLessThanOrEqual(1);
    // A wind vector flipped 180 degrees inverts the windward component.
    const flipped = v3(-wind.x, 0, -wind.z);
    expect(windwardSlope(v3(0, 1500, 0), flipped, SEED)).toBeCloseTo(-slope, 6);
  });

  it("is bounded by 0.6 times the wind speed", () => {
    const lift = ridgeLiftMs(v3(100, 1600, 100), 8, wind, SEED);
    expect(lift).toBeGreaterThanOrEqual(0);
    expect(lift).toBeLessThanOrEqual(0.6 * 8 + 1e-9);
  });
});
