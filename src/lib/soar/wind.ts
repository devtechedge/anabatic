import { WIND } from "./constants";
import { clamp, type Vec3, v3 } from "./quat";

/** Bearing (degrees clockwise from north) the wind blows TOWARD. */
export function windBearingDeg(altitudeM: number): number {
  const veer = WIND.veerDeg * clamp(altitudeM / WIND.topAltitudeM, 0, 1);
  const from = WIND.directionFromDeg + veer;
  return (from + 180) % 360;
}

/**
 * Logarithmic wind profile. At the default slider value of 4 m/s this reads
 * 4 m/s at the surface and 12 m/s at 2500 m, exactly as BRIEF.md section 5
 * specifies. The slider scales the whole profile.
 */
export function windProfileMs(altitudeM: number, surfaceMs: number): number {
  const top = surfaceMs * WIND.topFactor;
  const t = Math.log1p(Math.max(altitudeM, 0) / 10) / Math.log1p(WIND.topAltitudeM / 10);
  return surfaceMs + (top - surfaceMs) * clamp(t, 0, 1);
}

/** Horizontal wind vector in metres per second for a given altitude. */
export function windVector(altitudeM: number, surfaceMs: number): Vec3 {
  const speed = windProfileMs(altitudeM, surfaceMs);
  const bearing = (windBearingDeg(altitudeM) * Math.PI) / 180;
  // North is -Z, east is +X.
  return v3(Math.sin(bearing) * speed, 0, -Math.cos(bearing) * speed);
}

/** Smooth two-value interpolation used for gusts. */
export function gustNoise(t: number, rateHz: number): number {
  const phase = t * rateHz;
  const i = Math.floor(phase);
  const f = phase - i;
  const a = hashish(i);
  const b = hashish(i + 1);
  const s = f * f * (3 - 2 * f);
  return a + (b - a) * s;
}

/** Tiny deterministic 1D hash so gusts stay reproducible without Math.random. */
function hashish(n: number): number {
  let h = Math.imul(n | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return ((h >>> 0) / 4294967296) * 2 - 1;
}
