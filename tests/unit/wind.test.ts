import { describe, expect, it } from "vitest";
import { WIND } from "@/lib/soar/constants";
import { gustNoise, windBearingDeg, windProfileMs, windVector } from "@/lib/soar/wind";

describe("wind profile", () => {
  it("reads 4 m/s at the surface and 12 m/s at 2,500 m at default strength", () => {
    expect(windProfileMs(0, 4)).toBeCloseTo(4, 6);
    expect(windProfileMs(2500, 4)).toBeCloseTo(12, 6);
  });

  it("rises monotonically with altitude", () => {
    let previous = -1;
    for (let alt = 0; alt <= 2500; alt += 250) {
      const now = windProfileMs(alt, 4);
      expect(now).toBeGreaterThan(previous);
      previous = now;
    }
  });

  it("scales the whole profile from the slider, capped at 10 m/s", () => {
    expect(windProfileMs(0, 0)).toBe(0);
    expect(windProfileMs(2500, 10)).toBeCloseTo(30, 6);
    expect(WIND.sliderMaxMs).toBe(10);
  });

  it("blows from 240 degrees and veers aloft", () => {
    expect(windBearingDeg(0)).toBeCloseTo(60, 6);
    expect(windBearingDeg(2500)).toBeCloseTo(70, 6);
  });

  it("produces a horizontal vector of the profile speed", () => {
    const v = windVector(0, 4);
    expect(Math.hypot(v.x, v.z)).toBeCloseTo(4, 6);
    expect(v.y).toBe(0);
    // From 240 deg means toward 60 deg: east and north positive.
    expect(v.x).toBeGreaterThan(0);
    expect(v.z).toBeLessThan(0);
  });
});

describe("gust noise", () => {
  it("is deterministic and bounded", () => {
    for (let t = 0; t < 10; t += 0.37) {
      const g = gustNoise(t, 2);
      expect(g).toBe(gustNoise(t, 2));
      expect(Math.abs(g)).toBeLessThanOrEqual(1.0001);
    }
  });

  it("changes over time at the briefed 2 Hz", () => {
    expect(gustNoise(0, 2)).not.toBe(gustNoise(0.4, 2));
  });
});
