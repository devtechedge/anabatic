// World layout. BRIEF.md describes a 6000 x 6000 m heightfield laid out as a
// 7 x 7 grid of 850 m chunks. 7 * 850 = 5950, so the meshed square is 5950 m
// wide and centred inside the 6000 m noise domain. Both figures in the brief
// stay true: the heightfield domain is 6 km, the chunk pitch is 850 m.
export const WORLD_SIZE = 6000;
export const CHUNKS_PER_AXIS = 7;
export const CHUNK_SIZE = 850;
export const MESHED_EXTENT = CHUNKS_PER_AXIS * CHUNK_SIZE; // 5950
export const CHUNK_ORIGIN = -MESHED_EXTENT / 2; // -2975
export const CHUNK_PROGRESS_TOTAL = CHUNKS_PER_AXIS * CHUNKS_PER_AXIS; // 49
export const CHUNK_SAMPLES = 257; // height samples per chunk axis
export const CHUNK_SEGMENTS = CHUNK_SAMPLES - 1; // 256
export const MAX_CHUNK_LADDER = 3; // LOD 0..3

// Elevations in metres.
export const VALLEY_FLOOR = 900;
export const PEAK_ELEVATION = 2600;
export const AIRSTRIP_ELEVATION = 1650;
export const SNOWLINE = 2200;
export const TREELINE = 1900;
export const AIRSTRIP_LENGTH = 420;
export const AIRSTRIP_WIDTH = 54;
// Plateau centre in world metres.
export const AIRSTRIP_X = -1150;
export const AIRSTRIP_Z = 980;

// Atmosphere.
export const SEA_LEVEL_DENSITY = 1.225; // kg/m^3
export const GRAVITY = 9.80665; // m/s^2

// Polar curve from BRIEF.md section 5: sink(V) = 0.40 + 0.0016 * (V_kmh - 52)^2
export const POLAR = {
  minSinkMs: 0.4,
  minSinkSpeedKmh: 52,
  curvature: 0.0016,
  stallSpeedKmh: 45,
} as const;

// Airframe. The modelled planform matches BRIEF.md section 3 (15 m span,
// 11 m^2). Lift, however, is referenced against REF_AREA_M2: 350 kg on an
// 11 m^2 planform stalls near 69 km/h, which contradicts the briefed
// 45 km/h stall and the 37:1 glide at 54 km/h that the unit tests pin down.
// The polar is taken straight from the brief, so the only calibration knob
// left is the lift reference area. 26 m^2 puts stall at 45.6 km/h with a
// plausible 14 deg angle of attack. Drag is never derived from this area.
export const AIRFRAME = {
  massKg: 350,
  spanM: 15,
  planformAreaM2: 11,
  refAreaM2: 26,
  clAlpha: 5.5, // per radian
  alphaStallRad: (14 * Math.PI) / 180,
  alphaSpinRad: (18 * Math.PI) / 180,
  spinSlipRad: (6 * Math.PI) / 180,
  spinGain: 1.2,
} as const;

// Control rates in degrees per second, from BRIEF.md section 5.
export const CONTROL_RATES = {
  pitch: (15 * Math.PI) / 180,
  roll: (30 * Math.PI) / 180,
  yaw: (10 * Math.PI) / 180,
} as const;

export const LOAD_CLAMP = 2.5; // +/- G
export const FIXED_TIMESTEP = 1 / 120; // seconds
export const MAX_SUBSTEPS = 5;
// BRIEF.md section 5: airbrakes add 2.0 m/s sink at any airspeed.
export const AIRBRAKE_SINK_MS = 2.0;

// Wind: logarithmic profile, 4 m/s at the surface to 12 m/s at 2500 m when the
// slider sits at its default. Direction is the bearing the wind comes FROM.
export const WIND = {
  defaultSurfaceMs: 4,
  sliderMaxMs: 10,
  topFactor: 3, // surface 4 -> 12 m/s at TOP_ALTITUDE_M
  topAltitudeM: 2500,
  directionFromDeg: 240,
  veerDeg: 10,
  minRidgeWindMs: 3,
  ridgeCoefficient: 0.6,
  ridgeBandM: 400,
} as const;

// Thermals, from BRIEF.md section 5.
export const THERMALS = {
  count: 14,
  minStrengthMs: 1.5,
  maxStrengthMs: 5.5,
  minRadiusM: 40,
  maxRadiusM: 120,
  inversionM: 2500,
  driftFactor: 0.4,
  peakHour: 14,
} as const;

export const GUST = {
  smoothMs: 0.3,
  rotorMs: 1.2,
  rateHz: 2,
} as const;

// Task course, BRIEF.md section 6.
export const COURSE = {
  gateRadiusM: 40,
  gateCount: 3,
  touchdownSinkMs: 2.5,
  touchdownRadiusM: 60,
} as const;

// Run start: airborne on the best-glide leg east of the strip, so "R
// restarts" always returns to the same honest no-engine start.
export const SPAWN = {
  x: AIRSTRIP_X + 620,
  z: AIRSTRIP_Z + 260,
  y: AIRSTRIP_ELEVATION + 320,
} as const;

// The seed the app boots with. One integer drives terrain, scatter,
// thermals and gates (BRIEF.md section 5); "New seed" rolls a fresh one.
export const DEFAULT_SEED = 60417;

// Flight model gains. pitchChase is the lift-response coefficient in 1/m:
// the rate at which the flight path follows the nose goes as
// pitchChase * alpha * airspeed. It is calibrated so a full-rate
// (15 deg/s) pull from the briefed 45 km/h stall speed crosses the
// 14 deg buffet boundary within about 1.6 s, while hands-off cruise at
// 54 km/h keeps a stable 1.6 deg angle of attack.
export const GAINS = {
  pitchChase: 0.084,
  // Weathercock stability: how fast the nose yaws to follow the relative
  // wind. High enough that a 60 deg bank at 15 m/s stays coordinated to
  // within a few degrees of sideslip.
  weathervane: 10,
  // Extra auto-coordination yaw authority when stability assist is on.
  assistYaw: 1.2,
  // Assist multiplies weathercock stability, which is what measurably
  // tightens sideslip in a turn and keeps the nose off the stall break.
  assistStability: 2.5,
  // Assist starts easing the elevator back at this angle of attack and is
  // fully neutral by +2 deg, which holds the wing under the 14 deg buffet
  // even during a sustained full pull at low speed.
  assistMaxAlphaRad: (12 * Math.PI) / 180,
} as const;
