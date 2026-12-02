import { DEFAULT_SEED, WIND } from "@/lib/soar/constants";
import { buildThermals, type Thermal } from "@/lib/soar/thermals";
import type { StateCreator } from "zustand";
import type { SimState } from "./types";

/** Golden-hour default: 17:00 keeps the sun near the briefed 15 deg. */
export const DEFAULT_HOUR = 17;

/**
 * World settings. Wind and hour feed the flight env every step; seed
 * drives terrain, scatter, thermals and gates together, so changing it
 * bumps worldVersion and the whole range regenerates.
 */
export interface EnvironmentSlice {
  seed: number;
  /** 06:00 to 18:00, BRIEF.md section 6. */
  hourOfDay: number;
  /** Surface wind slider value, 0 to 10 m/s. */
  windSurfaceMs: number;
  thermals: Thermal[];
  /** Incremented when the world must rebuild from a new seed. */
  worldVersion: number;
  setWindSurface: (ms: number) => void;
  setHourOfDay: (hour: number) => void;
  setSeed: (seed: number) => void;
  /** Roll a fresh seed and regenerate everything (New seed button). */
  newWorld: () => void;
}

function rollSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] ?? DEFAULT_SEED;
}

export const createEnvironmentSlice: StateCreator<SimState, [], [], EnvironmentSlice> = (
  set,
  get,
) => ({
  seed: DEFAULT_SEED,
  hourOfDay: DEFAULT_HOUR,
  windSurfaceMs: WIND.defaultSurfaceMs,
  thermals: buildThermals(DEFAULT_SEED),
  worldVersion: 0,
  setWindSurface: (ms) => set({ windSurfaceMs: Math.min(Math.max(ms, 0), WIND.sliderMaxMs) }),
  setHourOfDay: (hour) => set({ hourOfDay: Math.min(Math.max(hour, 6), 18) }),
  setSeed: (seed) => {
    const next = Math.trunc(seed);
    set({
      seed: next,
      thermals: buildThermals(next),
      worldVersion: get().worldVersion + 1,
    });
    // New world: new gates, fresh run over the new terrain.
    get().resetTask();
    get().restartRun();
  },
  newWorld: () => get().setSeed(rollSeed()),
});
