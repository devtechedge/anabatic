import {
  AIRBRAKE_SINK_MS,
  AIRFRAME,
  CONTROL_RATES,
  FIXED_TIMESTEP,
  GAINS,
  GRAVITY,
  LOAD_CLAMP,
  MAX_SUBSTEPS,
  SPAWN,
} from "./constants";
import { polarSinkMs } from "./polar";
import {
  clamp,
  qAxes,
  qFromAxisAngle,
  qInvRotate,
  qMul,
  qNormalize,
  qRotate,
  rotateAxisAngle,
  type Quat,
  v3,
  vCross,
  vDot,
  vLength,
  vNormalize,
  vScale,
  type Vec3,
} from "./quat";
import { heightAt } from "./terrain";
import { airmassVector, type Thermal } from "./thermals";

/**
 * Pilot input, all axes -1..1. Airbrake is a held toggle (Space).
 * BRIEF.md section 6: every one of these must alter the simulation.
 */
export interface ControlInput {
  pitch: number; // +1 = pull
  roll: number; // +1 = roll right
  yaw: number; // +1 = yaw right
  airbrake: boolean;
}

export const NEUTRAL_CONTROLS: ControlInput = { pitch: 0, roll: 0, yaw: 0, airbrake: false };

/** Everything the model reads from the world but does not own. */
export interface FlightEnv {
  windSurfaceMs: number;
  hourOfDay: number;
  seed: number;
  thermals: Thermal[];
  assist: boolean;
}

export interface FlightState {
  position: Vec3;
  /** Airmass-relative velocity: this is what the wing feels. */
  velocityAir: Vec3;
  orientation: Quat;
  // Derived each step, safe to display directly.
  airspeedMs: number;
  aoaRad: number;
  sideslipRad: number;
  bankRad: number;
  loadFactor: number;
  /** 0 at clean, 1 at or past the 18 deg spin threshold. */
  stallSeverity: number;
  spinning: boolean;
  /** Latched spin rotation direction: +1, -1 or 0. */
  spinDir: number;
  authority: number;
  /** Ground-referenced vertical speed, m/s; this is the vario. */
  verticalSpeedMs: number;
  /** Airmass vertical component at the current position, m/s. */
  liftMs: number;
  airmass: Vec3;
  /** True only on the single step the wing touched terrain. */
  contact: boolean;
  contactSinkMs: number;
  onGround: boolean;
}

/** Bearing in radians toward a world-space delta (0 = north, +90 = east). */
function bearingOf(dx: number, dz: number): number {
  return Math.atan2(dx, -dz);
}

/** Computes all display fields for a given physical state. */
function derive(
  airmass: Vec3,
  position: Vec3,
  velocityAir: Vec3,
  orientation: Quat,
  spinning: boolean,
  spinDir: number,
  contact: boolean,
  contactSinkMs: number,
  onGround: boolean,
  loadFactor?: number,
): FlightState {
  const airspeedMs = vLength(velocityAir);
  const axes = qAxes(orientation);
  const vBody = qInvRotate(orientation, velocityAir);
  const aoaRad = airspeedMs > 1 ? clamp(Math.atan2(-vBody.y, -vBody.z), -1.4, 1.4) : 0;
  const sideslipRad = airspeedMs > 1 ? Math.atan2(vBody.x, -vBody.z) : 0;
  const bankRad = Math.atan2(-axes.right.y, axes.up.y);
  const load =
    loadFactor ??
    clamp(1 / Math.cos(clamp(bankRad, -1.553, 1.553)), -LOAD_CLAMP, LOAD_CLAMP);
  const over = Math.abs(aoaRad) - AIRFRAME.alphaStallRad;
  const stallSeverity =
    over <= 0 ? 0 : clamp(over / (AIRFRAME.alphaSpinRad - AIRFRAME.alphaStallRad), 0, 1);
  return {
    position,
    velocityAir,
    orientation,
    airspeedMs,
    aoaRad,
    sideslipRad,
    bankRad,
    loadFactor: load,
    stallSeverity,
    spinning,
    spinDir,
    authority: 1,
    verticalSpeedMs: velocityAir.y + airmass.y,
    liftMs: airmass.y,
    airmass,
    contact,
    contactSinkMs,
    onGround,
  };
}

/**
 * Spawn on the best-glide leg east of the strip, facing the range by
 * default or an explicit bearing.
 */
export function createInitialFlight(headingRad?: number): FlightState {
  const position = v3(SPAWN.x, SPAWN.y, SPAWN.z);
  const bearing = headingRad ?? bearingOf(-SPAWN.x, -SPAWN.z);
  const orientation = qFromAxisAngle(v3(0, 1, 0), -bearing);
  const dir = v3(Math.sin(bearing), 0, -Math.cos(bearing));
  const speed = Math.sqrt(52 * 52 + 250) / 3.6; // best glide, ~15.1 m/s
  const velocityAir = vScale(dir, speed);
  return derive(v3(0, 0, 0), position, velocityAir, orientation, false, 0, false, 0, false);
}

function stallSeverityOf(aoa: number): number {
  const over = Math.abs(aoa) - AIRFRAME.alphaStallRad;
  if (over <= 0) return 0;
  return clamp(over / (AIRFRAME.alphaSpinRad - AIRFRAME.alphaStallRad), 0, 1);
}

function controlAuthorityOf(aoa: number): number {
  const over = Math.abs(aoa) - AIRFRAME.alphaSpinRad;
  if (over <= 0) return 1;
  return clamp(1 - over / ((6 * Math.PI) / 180), 0.15, 1);
}

/**
 * One fixed step of the 6-DOF model (BRIEF.md section 5), entirely in the
 * airmass frame: gravity and polar drag change speed, lift turns the
 * velocity vector toward the commanded attitude at a rate proportional to
 * angle of attack, and banked lift swings the path around the vertical.
 * Ground position adds the airmass back, so thermals carry the glider.
 */
export function stepFlight(
  state: FlightState,
  input: ControlInput,
  env: FlightEnv,
  timeS: number,
  dt: number,
): FlightState {
  const airmass = airmassVector(
    state.position,
    env.windSurfaceMs,
    env.hourOfDay,
    env.seed,
    env.thermals,
    timeS,
  );

  if (state.onGround) {
    return { ...state, contact: false, airmass };
  }

  let speed = Math.max(vLength(state.velocityAir), 2);
  let dir = vNormalize(state.velocityAir, qRotate(state.orientation, v3(0, 0, -1)));

  let aoa = state.aoaRad;
  let beta = state.sideslipRad;
  if (speed > 3) {
    const vBody = qInvRotate(state.orientation, state.velocityAir);
    aoa = clamp(Math.atan2(-vBody.y, -vBody.z), -1.4, 1.4);
    beta = Math.atan2(vBody.x, -vBody.z);
  }

  const axes = qAxes(state.orientation);
  const bank = Math.atan2(-axes.right.y, axes.up.y);

  // --- pilot commands -------------------------------------------------
  let pitchCmd = clamp(input.pitch, -1, 1);
  const rollCmd = clamp(input.roll, -1, 1);
  let yawCmd = clamp(input.yaw, -1, 1);

  if (env.assist) {
    // Ease the elevator out before the buffet; never reach 14 deg AoA.
    const over = aoa - GAINS.assistMaxAlphaRad;
    if (over > 0 && pitchCmd > 0) {
      pitchCmd *= clamp(1 - over / ((2 * Math.PI) / 180), 0, 1);
    }
    // Auto-coordinate: nudge the rudder to zero sideslip.
    yawCmd = clamp(yawCmd + GAINS.assistYaw * beta, -1, 1);
  }

  // --- load factor ----------------------------------------------------
  const cosBank = Math.cos(bank);
  let load = 1 / (Math.abs(cosBank) < 0.05 ? 0.05 * Math.sign(cosBank || 1) : cosBank);
  load += (speed * pitchCmd * CONTROL_RATES.pitch) / GRAVITY;
  const loadClamp = env.assist ? 2 : LOAD_CLAMP;
  load = clamp(load, -loadClamp, loadClamp);

  // --- spin state -----------------------------------------------------
  const sevBase = stallSeverityOf(aoa);
  let spinning = state.spinning;
  let spinDir = state.spinDir;
  const slipMag = Math.abs(beta);
  if (!spinning && !env.assist && sevBase >= 1 && slipMag >= AIRFRAME.spinSlipRad) {
    spinning = true;
    spinDir = beta >= 0 ? 1 : -1;
  }
  if (spinning && Math.abs(aoa) < AIRFRAME.alphaStallRad) {
    spinning = false;
    spinDir = 0;
  }
  // Breaking the autorotation with opposite rudder clears the spin even
  // while the wing is still stalled: the rotation is what latches it.
  if (
    spinning &&
    slipMag > 1e-4 &&
    Math.sign(beta) !== spinDir &&
    slipMag < AIRFRAME.spinSlipRad * 2
  ) {
    spinning = false;
    spinDir = 0;
  }

  // --- orientation rates ---------------------------------------------
  let omegaX = pitchCmd * CONTROL_RATES.pitch;
  let omegaY = -yawCmd * CONTROL_RATES.yaw;
  let omegaZ = -rollCmd * CONTROL_RATES.roll;

  // Weathercock stability yaws the nose onto the relative wind.
  const stability = GAINS.weathervane * Math.cos(clamp(bank, -1.2, 1.2));
  omegaY += -stability * beta;

  if (spinning) {
    // Latched autorotation: yaw and roll into the spin, nose dropped so
    // the descent holds the wing past the critical angle.
    const spinYaw = AIRFRAME.spinGain * 0.6 * spinDir; // ~41 deg/s
    omegaY += -spinYaw;
    omegaZ += -0.35 * spinDir;
    omegaX -= 0.9 * sevBase;
    // Full opposite rudder gains the authority needed to break out.
    if (Math.sign(yawCmd) === -spinDir && Math.abs(yawCmd) > 0.5) {
      omegaY += -yawCmd * CONTROL_RATES.yaw * 5;
    }
  }

  const auth = controlAuthorityOf(aoa);
  omegaX *= auth;
  omegaY *= Math.max(auth, 0.4);
  omegaZ *= Math.max(auth, 0.4);

  let orientation = state.orientation;
  if (dt > 0) {
    const dq = qMul(orientation, {
      x: omegaX * dt * 0.5,
      y: omegaY * dt * 0.5,
      z: omegaZ * dt * 0.5,
      w: 0,
    });
    orientation = qNormalize({
      x: orientation.x + dq.x,
      y: orientation.y + dq.y,
      z: orientation.z + dq.z,
      w: orientation.w + dq.w,
    });
  }

  // --- speed along the path ------------------------------------------
  const brake = input.airbrake ? AIRBRAKE_SINK_MS : 0;
  const effSink = (polarSinkMs(speed) + brake) * Math.max(Math.abs(load), 0.3);
  const gamma = Math.atan(effSink / Math.max(speed, 4));
  const dV = -GRAVITY * dir.y - (GRAVITY * effSink) / Math.max(speed, 4);
  speed = clamp(speed + dV * dt, 2, 90);

  // --- turn the flight path toward the commanded attitude -------------
  const newAxes = qAxes(orientation);
  const target = qRotate(orientation, v3(0, -Math.sin(gamma), -Math.cos(gamma)));
  const cross = vCross(dir, target);
  const error = Math.atan2(vDot(cross, newAxes.right), clamp(vDot(dir, target), -1, 1));
  dir = rotateAxisAngle(dir, newAxes.right, GAINS.pitchChase * error * speed * dt);

  const bankTurn = clamp(
    (GRAVITY * Math.tan(clamp(bank, -1.45, 1.45))) / Math.max(speed, 5),
    -4,
    4,
  );
  dir = rotateAxisAngle(dir, v3(0, -1, 0), bankTurn * dt);
  dir = vNormalize(dir, qRotate(orientation, v3(0, 0, -1)));

  const velocityAir = vScale(dir, speed);

  // --- integrate ground position --------------------------------------
  const prev = state.position;
  const position = v3(
    prev.x + (velocityAir.x + airmass.x) * dt,
    prev.y + (velocityAir.y + airmass.y) * dt,
    prev.z + (velocityAir.z + airmass.z) * dt,
  );

  let contact = false;
  let contactSinkMs = 0;
  let onGround = false;
  const groundY = heightAt(position.x, position.z, env.seed);
  if (position.y <= groundY) {
    contact = true;
    contactSinkMs = Math.max(0, -(velocityAir.y + airmass.y));
    position.y = groundY;
    onGround = true;
  }

  const next = derive(
    airmass,
    position,
    velocityAir,
    orientation,
    spinning,
    spinDir,
    contact,
    contactSinkMs,
    onGround,
    load,
  );
  next.authority = auth;
  return next;
}

// --- fixed-timestep runner --------------------------------------------

export interface FlightRunner {
  state: FlightState;
  input: ControlInput;
  /** Simulation clock, seconds; drives gust phase. */
  timeS: number;
  /** Leftover time from the previous frame, seconds. */
  accumulator: number;
}

export function createRunner(headingRad?: number): FlightRunner {
  return {
    state: createInitialFlight(headingRad),
    input: { ...NEUTRAL_CONTROLS },
    timeS: 0,
    accumulator: 0,
  };
}

/**
 * Advances the runner by one rendered frame: consumes frameDt in fixed
 * 1/120 s slices, at most MAX_SUBSTEPS of them (BRIEF.md section 5), and
 * carries the remainder instead of spiralling.
 */
export function advanceRunner(
  runner: FlightRunner,
  env: FlightEnv,
  frameDt: number,
): FlightRunner {
  const clamped = Math.min(Math.max(frameDt, 0), 0.25);
  let acc = runner.accumulator + clamped;
  let state = runner.state;
  let timeS = runner.timeS;
  let steps = 0;
  while (acc >= FIXED_TIMESTEP && steps < MAX_SUBSTEPS) {
    state = stepFlight(state, runner.input, env, timeS, FIXED_TIMESTEP);
    timeS += FIXED_TIMESTEP;
    acc -= FIXED_TIMESTEP;
    steps += 1;
  }
  if (steps === MAX_SUBSTEPS && acc > FIXED_TIMESTEP) {
    acc = 0; // dropped frames: never let the backlog grow
  }
  return { ...runner, state, timeS, accumulator: acc };
}

/** Restart helper: fresh state, same world. */
export function resetRunner(runner: FlightRunner, headingRad?: number): FlightRunner {
  return { ...runner, state: createInitialFlight(headingRad), timeS: 0, accumulator: 0 };
}
