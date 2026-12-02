import { NEUTRAL_CONTROLS, type ControlInput, type FlightState } from "@/lib/soar/flight";
import type { StateCreator } from "zustand";
import type { SimState } from "./types";

/**
 * Pilot-facing flight state. The heavy runner lives in a ref inside the
 * sim loop; this slice only carries the snapshot each frame publishes so
 * the HUD can subscribe without owning simulation objects.
 */
export interface FlightSlice {
  /** Latest published snapshot; null until the first sim step. */
  flight: FlightState | null;
  /** Runner clock in seconds, matching the published snapshot. */
  simTimeS: number;
  /** Bumped by restart actions; the sim loop resets its runner on change. */
  runEpoch: number;
  controls: ControlInput;
  paused: boolean;
  /** Stability assist: auto-coordination, G limits, no spin entry. */
  assist: boolean;
  publishFlight: (flight: FlightState, timeS: number) => void;
  setControls: (patch: Partial<ControlInput>) => void;
  setPaused: (paused: boolean) => void;
  togglePause: () => void;
  setAssist: (assist: boolean) => void;
  /** R restart: fresh run over the same world. */
  restartRun: () => void;
}

export const createFlightSlice: StateCreator<SimState, [], [], FlightSlice> = (set) => ({
  flight: null,
  simTimeS: 0,
  runEpoch: 0,
  controls: { ...NEUTRAL_CONTROLS },
  paused: false,
  assist: true,
  publishFlight: (flight, timeS) => set({ flight, simTimeS: timeS }),
  setControls: (patch) => set((state) => ({ controls: { ...state.controls, ...patch } })),
  setPaused: (paused) => set({ paused }),
  togglePause: () => set((state) => ({ paused: !state.paused })),
  setAssist: (assist) => set({ assist }),
  restartRun: () =>
    set((state) => ({
      runEpoch: state.runEpoch + 1,
      paused: false,
      controls: { ...NEUTRAL_CONTROLS },
    })),
});
