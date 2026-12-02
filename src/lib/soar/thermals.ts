import { GUST, THERMALS, WIND } from "./constants";
import { hash2 } from "./noise";
import { clamp, type Vec3, v3 } from "./quat";
import { heightAt, terrainNormal } from "./terrain";
import { gustNoise, windVector } from "./wind";

export interface Thermal {
  /** World position of the column base, metres. */
  x: number;
  z: number;
  /** Core strength at the surface, m/s. */
  strengthMs: number;
  /** Gaussian 1-sigma radius, metres. */
  radiusM: number;
  /** Hour of peak activity, 14 by default. */
  peakHour: number;
}

/**
 * Builds the 14 seeded columns from BRIEF.md section 5. Same seed always
 * yields the same field, so "New seed" re-rolls thermals together with the
 * terrain.
 */
export function buildThermals(seed: number): Thermal[] {
  const thermals: Thermal[] = [];
  for (let i = 0; i < THERMALS.count; i += 1) {
    const rx = hash2(i, 101, seed + 5);
    const rz = hash2(i, 202, seed + 7);
    const rs = hash2(i, 303, seed + 11);
    const rr = hash2(i, 404, seed + 13);
    thermals.push({
      x: (rx - 0.5) * 5200,
      z: (rz - 0.5) * 5200,
      strengthMs: THERMALS.minStrengthMs + rs * (THERMALS.maxStrengthMs - THERMALS.minStrengthMs),
      radiusM: THERMALS.minRadiusM + rr * (THERMALS.maxRadiusM - THERMALS.minRadiusM),
      peakHour: THERMALS.peakHour,
    });
  }
  return thermals;
}

/**
 * Time-of-day multiplier: 0.35 at dawn and dusk, 1.0 at the 14:00 peak.
 * The brief asks for thermals scaled by sun elevation, peaking at 14:00.
 */
export function thermalTimeScale(hourOfDay: number): number {
  const t = clamp((hourOfDay - 6) / (THERMALS.peakHour - 6), 0, 1);
  const morning = 0.35 + 0.65 * t;
  if (hourOfDay <= THERMALS.peakHour) return morning;
  const evening = clamp((18 - hourOfDay) / (18 - THERMALS.peakHour), 0, 1);
  return 0.35 + 0.65 * evening;
}

/**
 * Vertical profile of one column: Gaussian radial falloff, zero at the
 * ground, capped at the 2,500 m inversion. Returns m/s of rise.
 */
export function thermalRiseMs(
  thermal: Thermal,
  pos: Vec3,
  drift: Vec3,
  hourOfDay: number,
): number {
  const dx = pos.x - (thermal.x + drift.x);
  const dz = pos.z - (thermal.z + drift.z);
  const dist = Math.hypot(dx, dz);
  const radial = Math.exp(-(dist * dist) / (2 * thermal.radiusM * thermal.radiusM));

  // Zero at the surface, full strength by 300 m, hard cap at the inversion.
  const ground = clamp(pos.y / 300, 0, 1);
  const cap = 1 - smoothAbove(pos.y, THERMALS.inversionM, 200);
  return thermal.strengthMs * radial * ground * cap * thermalTimeScale(hourOfDay);
}

function smoothAbove(y: number, edge: number, span: number): number {
  const t = clamp((y - edge) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Total updraft at a world position: the sum of every column, plus the
 * sun-facing slope bonus that lets a heated face trigger a trigger thermal.
 * `timeS` is the simulation clock; columns slide downwind at 0.4x wind for
 * as long as the run has been going (BRIEF.md section 5).
 */
export function updraftMs(
  thermals: Thermal[],
  pos: Vec3,
  windSurfaceMs: number,
  hourOfDay: number,
  seed: number,
  timeS: number,
): number {
  const drift = thermalDrift(windSurfaceMs, timeS);
  let rise = 0;
  for (const t of thermals) {
    rise += thermalRiseMs(t, pos, drift, hourOfDay);
  }
  rise += slopeThermalBonus(pos, hourOfDay, seed);
  return rise;
}

/** Columns drift downwind at 0.4x wind speed (BRIEF.md section 5). */
export function thermalDrift(windSurfaceMs: number, timeS: number): Vec3 {
  const speed = windSurfaceMs * THERMALS.driftFactor;
  // Same bearing convention as wind.ts: 240 degrees FROM blows toward 60.
  const bearing = ((WIND.directionFromDeg + 180) * Math.PI) / 180;
  const distance = speed * Math.max(timeS, 0);
  return v3(Math.sin(bearing) * distance, 0, -Math.cos(bearing) * distance);
}

/**
 * Extra lift on sun-facing slopes during daylight. Aspect is measured
 * against the sun bearing; only heated faces add rise.
 */
export function slopeThermalBonus(pos: Vec3, hourOfDay: number, seed: number): number {
  const scale = thermalTimeScale(hourOfDay);
  if (scale <= 0.36) return 0;
  const normal = terrainNormal(pos.x, pos.z, seed);
  // Golden-hour sun sits low in the west-south-west, near the wind quadrant.
  const sunBearing = ((WIND.directionFromDeg + 7.5) * Math.PI) / 180;
  const sunDir = v3(Math.sin(sunBearing) * 0.96, 0.26, -Math.cos(sunBearing) * 0.96);
  const facing = Math.max(0, normal.x * sunDir.x + normal.y * sunDir.y + normal.z * sunDir.z);
  return facing * facing * 0.8 * scale;
}

/**
 * How directly a slope faces into the wind: 1 dead into it, -1 dead down
 * wind, 0 crosswind. Shared by ridge lift and lee rotor.
 */
export function windwardSlope(pos: Vec3, windVec: Vec3, seed: number): number {
  const normal = terrainNormal(pos.x, pos.z, seed);
  const windLen = Math.hypot(windVec.x, windVec.z);
  if (windLen < 1e-6) return 0;
  return -(normal.x * windVec.x + normal.z * windVec.z) / windLen;
}

/**
 * Ridge lift: 0.6 * wind speed * windward slope component, active within
 * 400 m above slopes when the wind is at least 3 m/s (BRIEF.md section 5).
 */
export function ridgeLiftMs(pos: Vec3, windSurfaceMs: number, windVec: Vec3, seed: number): number {
  if (windSurfaceMs < WIND.minRidgeWindMs) return 0;
  const windLen = Math.hypot(windVec.x, windVec.z);
  const windward = windwardSlope(pos, windVec, seed);
  if (windward <= 0) return 0;

  // Fade out with height above the local ground so lift hugs the slopes.
  const groundY = heightAt(pos.x, pos.z, seed);
  const heightAbove = Math.max(0, pos.y - groundY);
  const band = 1 - clamp(heightAbove / WIND.ridgeBandM, 0, 1);
  return WIND.ridgeCoefficient * windLen * windward * band;
}

/**
 * Full airmass vector at a world position: logarithmic mean wind, 0.3 m/s
 * smooth gusts at 2 Hz, 1.2 m/s lee rotor behind windward slopes, thermal
 * columns and ridge lift. The flight model subtracts this from the ground
 * velocity to get the air the wing actually feels.
 */
export function airmassVector(
  pos: Vec3,
  windSurfaceMs: number,
  hourOfDay: number,
  seed: number,
  thermals: Thermal[],
  timeS: number,
): Vec3 {
  const mean = windVector(pos.y, windSurfaceMs);
  const g1 = gustNoise(timeS, GUST.rateHz);
  const g2 = gustNoise(timeS + 13.7, GUST.rateHz);
  const g3 = gustNoise(timeS + 27.3, GUST.rateHz);

  const thermal = updraftMs(thermals, pos, windSurfaceMs, hourOfDay, seed, timeS);
  const ridge = ridgeLiftMs(pos, windSurfaceMs, mean, seed);

  let rotor = 0;
  const windward = windwardSlope(pos, mean, seed);
  if (windward < 0) {
    const groundY = heightAt(pos.x, pos.z, seed);
    const band = 1 - clamp((pos.y - groundY) / WIND.ridgeBandM, 0, 1);
    rotor = -windward * GUST.rotorMs * band * gustNoise(timeS + 41.1, GUST.rateHz);
  }

  return v3(
    mean.x + g1 * GUST.smoothMs,
    g3 * GUST.smoothMs + thermal + ridge + rotor,
    mean.z + g2 * GUST.smoothMs,
  );
}
