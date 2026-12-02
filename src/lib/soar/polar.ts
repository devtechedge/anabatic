import { AIRFRAME, POLAR } from "./constants";
import { clamp } from "./quat";

/**
 * Sink rate in m/s at an airspeed of vMs metres per second.
 * BRIEF.md section 5: sink(V) = 0.40 + 0.0016 * (V_kmh - 52)^2
 */
export function polarSinkMs(vMs: number): number {
  const vKmh = Math.abs(vMs) * 3.6;
  const delta = vKmh - POLAR.minSinkSpeedKmh;
  return POLAR.minSinkMs + POLAR.curvature * delta * delta;
}

/** Sink rate for a display speed already expressed in km/h. */
export function polarSinkFromKmh(vKmh: number): number {
  const delta = vKmh - POLAR.minSinkSpeedKmh;
  return POLAR.minSinkMs + POLAR.curvature * delta * delta;
}

/** Glide ratio L/D at an airspeed of vMs metres per second. */
export function glideRatio(vMs: number): number {
  const speed = Math.abs(vMs);
  if (speed < 1e-6) return 0;
  return speed / polarSinkMs(speed);
}

/** Airspeed of minimum sink, metres per second. */
export function minSinkSpeedMs(): number {
  return POLAR.minSinkSpeedKmh / 3.6;
}

/** Airspeed of best glide, metres per second. */
export function bestGlideSpeedMs(): number {
  // Maximise V / (c0 + c1 * (V_kmh - v0)^2). Differentiating gives
  // V_kmh = sqrt(v0^2 + c0 / c1).
  const v0 = POLAR.minSinkSpeedKmh;
  return Math.sqrt(v0 * v0 + POLAR.minSinkMs / POLAR.curvature) / 3.6;
}

/**
 * Drag in newtons that reproduces the polar in a steady glide:
 * D = W * sin(gamma) and sin(gamma) = sink / V. Drag never comes from a
 * CD0 + k*CL^2 curve, because the briefed polar is the contract.
 */
export function polarDragN(vMs: number, massKg: number, gravity: number, loadFactor: number): number {
  const speed = Math.max(Math.abs(vMs), 1);
  const load = Math.max(loadFactor, 0.3);
  return (massKg * gravity * polarSinkMs(speed) * load) / speed;
}

/**
 * Control authority from 1 (clean) to 0.15 (deep mush), falling linearly
 * past the briefed 18 deg spin entry. The 14 deg buffet is feedback, not an
 * authority cut: the wing must still be able to reach the spin threshold
 * when flown uncoordinated, as BRIEF.md section 5 requires.
 */
export function controlAuthority(alphaRad: number): number {
  const over = Math.abs(alphaRad) - AIRFRAME.alphaSpinRad;
  if (over <= 0) return 1;
  return clamp(1 - over / ((6 * Math.PI) / 180), 0.15, 1);
}

/** 0 when clean, 1 when the angle of attack is at or past the spin threshold. */
export function stallSeverity(alphaRad: number): number {
  const over = Math.abs(alphaRad) - AIRFRAME.alphaStallRad;
  if (over <= 0) return 0;
  const spinBand = AIRFRAME.alphaSpinRad - AIRFRAME.alphaStallRad;
  return clamp(over / spinBand, 0, 1);
}
