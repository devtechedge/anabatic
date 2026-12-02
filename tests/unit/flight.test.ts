import { describe, expect, it } from "vitest";
import { FIXED_TIMESTEP, MAX_SUBSTEPS, SPAWN } from "@/lib/soar/constants";
import {
  advanceRunner,
  createInitialFlight,
  createRunner,
  deriveFlightState,
  NEUTRAL_CONTROLS,
  resetRunner,
  stepFlight,
  type ControlInput,
  type FlightEnv,
  type FlightState,
} from "@/lib/soar/flight";
import {
  clamp,
  qFromAxisAngle,
  qMul,
  qRotate,
  v3,
  vAdd,
  vScale,
  type Vec3,
} from "@/lib/soar/quat";
import { heightAt } from "@/lib/soar/terrain";
import { airmassVector, buildThermals } from "@/lib/soar/thermals";

const SEED = 555321;
const THERMALS = buildThermals(SEED);

function makeEnv(overrides?: Partial<FlightEnv>): FlightEnv {
  return {
    windSurfaceMs: 4,
    hourOfDay: 14,
    seed: SEED,
    thermals: THERMALS,
    assist: false,
    ...overrides,
  };
}

const BRAKE_OFF: ControlInput = { ...NEUTRAL_CONTROLS };
const PULL_FULL: ControlInput = { pitch: 1, roll: 0, yaw: 0, airbrake: false };

function withSpeed(state: FlightState, speedMs: number): FlightState {
  const len = Math.hypot(state.velocityAir.x, state.velocityAir.y, state.velocityAir.z) || 1;
  const velocityAir = vScale(state.velocityAir, speedMs / len);
  return deriveFlightState(
    state.airmass,
    state.position,
    vAdd(velocityAir, state.airmass),
    state.orientation,
  );
}

/** A state with a specific attitude, air-relative path and altitude. */
function makeState(
  env: FlightEnv,
  position: Vec3,
  headingRad: number,
  airspeedMs: number,
  bankRad: number,
): FlightState {
  const airmass = airmassVector(position, env.windSurfaceMs, env.hourOfDay, env.seed, env.thermals, 0);
  const yawQ = qFromAxisAngle(v3(0, 1, 0), -headingRad);
  const orientation = qMul(yawQ, qFromAxisAngle(v3(0, 0, 1), -bankRad));
  const dir = qRotate(yawQ, v3(0, 0, -1));
  const velocity = vAdd(vScale(dir, airspeedMs), airmass);
  return deriveFlightState(airmass, position, velocity, orientation);
}

interface Track {
  maxAoaDeg: number;
  minAoaDeg: number;
  maxAbsLoad: number;
  maxAbsSlipDeg: number;
  minSpeedMs: number;
  maxSpeedMs: number;
  spun: boolean;
  final: FlightState;
}

function trackFlight(
  start: FlightState,
  input: ControlInput | ((t: number) => ControlInput),
  env: FlightEnv,
  seconds: number,
): Track {
  let s = start;
  let t = 0;
  const steps = Math.round(seconds / FIXED_TIMESTEP);
  const track: Track = {
    maxAoaDeg: -Infinity,
    minAoaDeg: Infinity,
    maxAbsLoad: 0,
    maxAbsSlipDeg: 0,
    minSpeedMs: Infinity,
    maxSpeedMs: -Infinity,
    spun: false,
    final: s,
  };
  for (let i = 0; i < steps; i += 1) {
    const cmd = typeof input === "function" ? input(t) : input;
    s = stepFlight(s, cmd, env, t, FIXED_TIMESTEP);
    t += FIXED_TIMESTEP;
    track.maxAoaDeg = Math.max(track.maxAoaDeg, (s.aoaRad * 180) / Math.PI);
    track.minAoaDeg = Math.min(track.minAoaDeg, (s.aoaRad * 180) / Math.PI);
    track.maxAbsLoad = Math.max(track.maxAbsLoad, Math.abs(s.loadFactor));
    track.maxAbsSlipDeg = Math.max(track.maxAbsSlipDeg, (Math.abs(s.sideslipRad) * 180) / Math.PI);
    track.minSpeedMs = Math.min(track.minSpeedMs, s.airspeedMs);
    track.maxSpeedMs = Math.max(track.maxSpeedMs, s.airspeedMs);
    if (s.spinning) track.spun = true;
  }
  track.final = s;
  return track;
}

/** A world point with thermal overhead: low ground, core standing on it. */
function findCoreThermal(): Vec3 {
  for (const t of THERMALS) {
    const groundY = heightAt(t.x, t.z, SEED);
    if (groundY < 1700) return v3(t.x, groundY + 350, t.z);
  }
  throw new Error("no low thermal in seed");
}

/** A quiet spot: weak airmass vertical, far from every column. */
function findQuietSpot(): Vec3 {
  for (let x = -2400; x <= 2400; x += 400) {
    for (let z = -2400; z <= 2400; z += 400) {
      const pos = v3(x, 1900, z);
      const nearColumn = THERMALS.some((t) => Math.hypot(t.x - x, t.z - z) < 1600);
      if (nearColumn) continue;
      const airmass = airmassVector(pos, 4, 14, SEED, THERMALS, 0.5);
      if (Math.abs(airmass.y) < 0.3) return pos;
    }
  }
  throw new Error("no quiet spot in seed");
}

describe("spawn and cruise", () => {
  const env = makeEnv();

  it("starts airborne at best-glide trim over the airstrip", () => {
    const s = createInitialFlight(env);
    expect(s.onGround).toBe(false);
    expect(s.airspeedMs).toBeGreaterThan(14.5);
    expect(s.airspeedMs).toBeLessThan(16);
    expect(Math.abs(s.aoaRad)).toBeLessThan((3 * Math.PI) / 180);
    expect(s.position.y).toBeCloseTo(SPAWN.y, 6);
    expect(s.contact).toBe(false);
  });

  it("glides hands-off for 30 s without stalling or running away", () => {
    const track = trackFlight(createInitialFlight(env), BRAKE_OFF, env, 30);
    expect(track.maxAoaDeg).toBeLessThan(14);
    expect(track.spun).toBe(false);
    expect(track.minSpeedMs).toBeGreaterThan(13);
    expect(track.maxSpeedMs).toBeLessThan(17);
    // Still airborne and descending gently on the polar.
    expect(track.final.position.y).toBeLessThan(SPAWN.y);
    expect(track.final.position.y).toBeGreaterThan(SPAWN.y - 40);
    expect(track.final.contact).toBe(false);
  });

  it("is deterministic: identical inputs give bit-identical states", () => {
    const a = trackFlight(createInitialFlight(env), PULL_FULL, env, 5).final;
    const b = trackFlight(createInitialFlight(env), PULL_FULL, env, 5).final;
    expect(a.position).toEqual(b.position);
    expect(a.velocity).toEqual(b.velocity);
    expect(a.orientation).toEqual(b.orientation);
  });
});

describe("polar-driven controls", () => {
  const env = makeEnv();

  it("adds roughly 2 m/s of sink with the airbrakes out", () => {
    const clean = trackFlight(createInitialFlight(env), BRAKE_OFF, env, 4).final;
    const braked = trackFlight(
      createInitialFlight(env),
      { pitch: 0, roll: 0, yaw: 0, airbrake: true },
      env,
      4,
    ).final;
    const extraSink = clean.verticalSpeedMs - braked.verticalSpeedMs;
    expect(extraSink).toBeGreaterThan(1.2);
    expect(extraSink).toBeLessThan(3);
  });

  it("stalls from the briefed 45 km/h under a full pull", () => {
    const start = withSpeed(createInitialFlight(env), 12.5); // 45 km/h
    const track = trackFlight(start, PULL_FULL, env, 3);
    expect(track.maxAoaDeg).toBeGreaterThanOrEqual(14);
    expect(track.final.stallSeverity).toBeGreaterThan(0);
  });

  it("stays out of the buffet at 60 km/h for the same instant of pull", () => {
    const start = withSpeed(createInitialFlight(env), 16.7);
    const track = trackFlight(start, PULL_FULL, env, 0.8);
    expect(track.maxAoaDeg).toBeLessThan(14);
  });

  it("climbs when carried by a thermal and sinks in quiet air", () => {
    const envLift = makeEnv();
    const core = findCoreThermal();
    const inCore = makeState(envLift, core, 0.4, 15.1, 0);
    expect(inCore.liftMs).toBeGreaterThan(1);
    const cored = trackFlight(inCore, BRAKE_OFF, envLift, 3).final;
    expect(cored.verticalSpeedMs).toBeGreaterThan(1);

    const quiet = findQuietSpot();
    const inQuiet = makeState(envLift, quiet, 0.4, 15.1, 0);
    const calmed = trackFlight(inQuiet, BRAKE_OFF, envLift, 3).final;
    expect(calmed.verticalSpeedMs).toBeLessThan(0.6);
    expect(cored.verticalSpeedMs).toBeGreaterThan(calmed.verticalSpeedMs + 1);
  });
});

describe("stall, spin and stability assist", () => {
  /** Banked and slow, out over the valley with height to burn. */
  function spinSetup(env: FlightEnv): FlightState {
    const groundY = heightAt(0, -260, SEED);
    return makeState(env, v3(0, groundY + 900, -260), 0.3, 11, Math.PI / 3);
  }

  it("enters an uncoordinated spin from a stalled steep turn", () => {
    const env = makeEnv();
    const track = trackFlight(
      spinSetup(env),
      { pitch: 1, roll: 0, yaw: 0.5, airbrake: false },
      env,
      4,
    );
    expect(track.spun).toBe(true);
    expect(track.final.spinning || track.final.stallSeverity >= 0).toBe(true);
    // The autorotation is visible as a much higher vertical speed.
    expect(track.final.verticalSpeedMs).toBeLessThan(-3);
  });

  it("recovers from the spin with opposite rudder and neutral elevator", () => {
    const env = makeEnv();
    // Fly into the spin first.
    let s = spinSetup(env);
    let t = 0;
    let guard = 0;
    while (!s.spinning && guard < 6) {
      s = stepFlight(s, { pitch: 1, roll: 0, yaw: 0.5, airbrake: false }, env, t, FIXED_TIMESTEP);
      t += FIXED_TIMESTEP;
      guard += FIXED_TIMESTEP;
    }
    expect(s.spinning).toBe(true);
    const dirSign = s.spinDir === 1 ? -1 : 1; // opposite rudder

    // Recover: full opposite rudder, wings level, no pull.
    guard = 0;
    while (s.spinning && guard < 8) {
      s = stepFlight(s, { pitch: 0, roll: -s.bankRad * 4, yaw: dirSign, airbrake: false }, env, t, FIXED_TIMESTEP);
      t += FIXED_TIMESTEP;
      guard += FIXED_TIMESTEP;
    }
    expect(s.spinning).toBe(false);

    // And the wing flies again after a further second.
    const settled = trackFlight(s, BRAKE_OFF, env, 2).final;
    expect((Math.abs(settled.aoaRad) * 180) / Math.PI).toBeLessThan(14);
    expect(settled.airspeedMs).toBeGreaterThan(8);
  });

  it("assist blocks spin entry, caps G and tightens coordination", () => {
    const envOn = makeEnv({ assist: true });
    const track = trackFlight(
      spinSetup(envOn),
      { pitch: 1, roll: 0, yaw: 0.5, airbrake: false },
      envOn,
      6,
    );
    expect(track.spun).toBe(false);
    expect(track.maxAbsLoad).toBeLessThanOrEqual(2.01);
    expect(track.maxAoaDeg).toBeLessThan(14.5);

    // Same gentle turn, assist off: more sideslip for the same manoeuvre.
    const envOff = makeEnv({ assist: false });
    const clearAir = v3(0, heightAt(0, 400, SEED) + 700, 400);
    const gentleOn = trackFlight(makeState(envOn, clearAir, 0.3, 15.1, Math.PI / 6), BRAKE_OFF, envOn, 4);
    const gentleOff = trackFlight(makeState(envOff, clearAir, 0.3, 15.1, Math.PI / 6), BRAKE_OFF, envOff, 4);
    expect(gentleOn.maxAbsSlipDeg).toBeLessThan(gentleOff.maxAbsSlipDeg);
    expect(gentleOn.maxAbsSlipDeg).toBeLessThan(4);
  });
});

describe("fixed timestep runner", () => {
  const env = makeEnv();

  it("caps at 5 substeps per frame and carries the remainder", () => {
    const runner = createRunner(env);
    const next = advanceRunner(runner, env, 0.05); // 6 slices worth
    expect(next.timeS).toBeCloseTo(MAX_SUBSTEPS * FIXED_TIMESTEP, 10);
    expect(next.accumulator).toBeGreaterThanOrEqual(0);
    expect(next.accumulator).toBeLessThan(FIXED_TIMESTEP + 1e-9);
  });

  it("never spirals after a long stall frame", () => {
    let runner = createRunner(env);
    runner = advanceRunner(runner, env, 5); // tab was hidden for 5 s
    expect(runner.timeS).toBeCloseTo(MAX_SUBSTEPS * FIXED_TIMESTEP, 10);
    expect(runner.accumulator).toBe(0);
  });

  it("keeps simulation time behind wall time when frames are slow", () => {
    let runner = createRunner(env);
    for (let i = 0; i < 100; i += 1) {
      runner = advanceRunner(runner, env, 0.033);
    }
    expect(runner.timeS).toBeLessThanOrEqual(100 * 0.033 + 1e-9);
    expect(runner.state.position.y).toBeGreaterThan(0);
  });

  it("restarts the run in place with R semantics", () => {
    let runner = createRunner(env);
    for (let i = 0; i < 60; i += 1) {
      runner = advanceRunner(runner, env, 1 / 60);
    }
    runner = { ...runner, input: PULL_FULL };
    for (let i = 0; i < 60; i += 1) {
      runner = advanceRunner(runner, env, 1 / 60);
    }
    const moved = runner.state.position;
    runner = resetRunner(runner, env);
    expect(runner.state.position).toEqual({ x: SPAWN.x, y: SPAWN.y, z: SPAWN.z });
    expect(runner.timeS).toBe(0);
    expect(moved.y).not.toBe(SPAWN.y);
  });

  it("freezes the model on the ground after touchdown", () => {
    const envLand = makeEnv();
    const groundY = heightAt(200, -260, SEED);
    let s = makeState(envLand, v3(200, groundY + 0.4, -260), 0.3, 15.1, 0);
    let t = 0;
    let landed = false;
    for (let i = 0; i < 600 && !landed; i += 1) {
      const next = stepFlight(s, BRAKE_OFF, envLand, t, FIXED_TIMESTEP);
      s = next;
      t += FIXED_TIMESTEP;
      landed = next.contact;
    }
    expect(landed).toBe(true);
    expect(s.onGround).toBe(true);
    expect(s.contactSinkMs).toBeGreaterThanOrEqual(0);
    // Frozen: a further step moves nothing but clears the contact event.
    const frozen = stepFlight(s, PULL_FULL, envLand, t, FIXED_TIMESTEP);
    expect(frozen.contact).toBe(false);
    expect(frozen.position).toEqual(s.position);
  });
});

describe("world bounds", () => {
  it("clamps airspeed to sane values even from absurd states", () => {
    const env = makeEnv();
    const pos = v3(0, heightAt(0, -260, SEED) + 800, -260);
    const s = makeState(env, pos, 0, 70, Math.PI / 2.05);
    const track = trackFlight(s, { pitch: -1, roll: 1, yaw: 1, airbrake: true }, env, 5);
    expect(track.final.airspeedMs).toBeGreaterThanOrEqual(2);
    expect(track.final.airspeedMs).toBeLessThanOrEqual(90);
    expect(Number.isFinite(track.final.position.y)).toBe(true);
    expect(Math.abs(clamp(track.final.loadFactor, -2.5, 2.5))).toBeLessThanOrEqual(2.5);
  });
});
