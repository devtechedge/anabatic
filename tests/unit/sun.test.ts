import { describe, expect, it } from "vitest";
import {
  sunAzimuthDeg,
  sunColor,
  sunDirection,
  sunElevationDeg,
  sunIntensity,
} from "@/lib/soar/sun";

describe("sun path", () => {
  it("rises in the east and sets in the west", () => {
    expect(sunAzimuthDeg(6)).toBe(60);
    expect(sunAzimuthDeg(12)).toBe(180);
    expect(sunAzimuthDeg(18)).toBe(300);
    expect(sunAzimuthDeg(6)).toBeLessThan(sunAzimuthDeg(18));
  });

  it("puts the golden-hour default at 15 degrees elevation", () => {
    expect(sunElevationDeg(17)).toBeCloseTo(15, 1);
    expect(sunElevationDeg(6)).toBeCloseTo(0, 5);
    expect(sunElevationDeg(18)).toBeCloseTo(0, 5);
    expect(sunElevationDeg(12)).toBeCloseTo(58, 5);
  });

  it("clamps hours outside the slider span", () => {
    expect(sunElevationDeg(4)).toBe(sunElevationDeg(6));
    expect(sunElevationDeg(21)).toBe(sunElevationDeg(18));
  });

  it("points the vector up at noon and low in the west at 17:00", () => {
    const noon = sunDirection(12);
    expect(noon.y).toBeCloseTo(Math.sin((58 * Math.PI) / 180), 5);
    const golden = sunDirection(17);
    expect(golden.y).toBeCloseTo(Math.sin((15 * Math.PI) / 180), 3);
    // 280 degrees bearing: west of north, i.e. negative x, slightly north.
    expect(golden.x).toBeLessThan(-0.9);
    expect(golden.z).toBeLessThan(0);
    const length = Math.hypot(golden.x, golden.y, golden.z);
    expect(length).toBeCloseTo(1, 6);
  });

  it("uses the briefed warm key at golden hour and white near noon", () => {
    const golden = sunColor(17);
    expect(golden.r).toBeCloseTo(1, 5);
    expect(golden.g).toBeCloseTo(0.788, 3);
    expect(golden.b).toBeCloseTo(0.541, 3);
    const noon = sunColor(12);
    expect(noon.g).toBeGreaterThan(golden.g);
  });

  it("holds key intensity at the briefed 3.0 through the day", () => {
    expect(sunIntensity(17)).toBeCloseTo(3, 5);
    expect(sunIntensity(12)).toBeCloseTo(3, 5);
    expect(sunIntensity(6)).toBeCloseTo(1.35, 5);
  });
});
