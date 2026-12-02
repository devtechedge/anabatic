import { clamp, lerp, type Vec3, v3 } from "./quat";

/** Slider span for time of day, BRIEF.md section 6. */
export const DAY_START_HOUR = 6;
export const DAY_END_HOUR = 18;

/**
 * Solar elevation for an hour of day: a sine arc peaking at 58 degrees at
 * noon. The briefed golden-hour default of 17:00 lands at exactly 15
 * degrees above the horizon (BRIEF.md section 2).
 */
export function sunElevationDeg(hourOfDay: number): number {
  const t = clamp((hourOfDay - DAY_START_HOUR) / 12, 0, 1);
  return 58 * Math.sin(Math.PI * t);
}

/**
 * Bearing of the sun: 60 degrees (east-north-east) at dawn, through due
 * south at noon, to 300 degrees (west-north-west) at dusk. Same bearing
 * convention as wind: 0 is north, +90 is east.
 */
export function sunAzimuthDeg(hourOfDay: number): number {
  const t = clamp((hourOfDay - DAY_START_HOUR) / 12, 0, 1);
  return 60 + t * 240;
}

/** Unit vector pointing at the sun for an hour of day. */
export function sunDirection(hourOfDay: number): Vec3 {
  const azimuth = (sunAzimuthDeg(hourOfDay) * Math.PI) / 180;
  const elevation = (sunElevationDeg(hourOfDay) * Math.PI) / 180;
  const horizontal = Math.cos(elevation);
  return v3(Math.sin(azimuth) * horizontal, Math.sin(elevation), -Math.cos(azimuth) * horizontal);
}

/** Briefed warm key #FFC98A at golden hour, warming further at dawn and dusk. */
const GOLDEN_KEY = { r: 1, g: 0.788, b: 0.541 };
/** Near-white key once the sun climbs past the golden band. */
const HIGH_KEY = { r: 1, g: 0.96, b: 0.9 };

/**
 * Key light colour: exactly the briefed #FFC98A at 15 degrees of
 * elevation, blending toward white as the sun rises (BRIEF.md section 6:
 * the time slider moves sun, light colour and thermal strength together).
 */
export function sunColor(hourOfDay: number): { r: number; g: number; b: number } {
  const t = clamp((sunElevationDeg(hourOfDay) - 15) / 35, 0, 1);
  return {
    r: lerp(GOLDEN_KEY.r, HIGH_KEY.r, t),
    g: lerp(GOLDEN_KEY.g, HIGH_KEY.g, t),
    b: lerp(GOLDEN_KEY.b, HIGH_KEY.b, t),
  };
}

/**
 * Key light intensity: the briefed 3.0 at golden hour and above, falling
 * to 1.35 at the horizon so dawn and dusk read as low light.
 */
export function sunIntensity(hourOfDay: number): number {
  const elevation = sunElevationDeg(hourOfDay);
  return 3 * (0.45 + 0.55 * clamp(elevation / 15, 0, 1));
}
