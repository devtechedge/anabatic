import { create } from "zustand";
import { createEnvironmentSlice } from "./environmentSlice";
import { createFlightSlice } from "./flightSlice";
import { createHudSlice } from "./hudSlice";
import { createTaskSlice } from "./taskSlice";
import type { SimState } from "./types";

/**
 * Single client store, four slices (BRIEF.md section 7). Components
 * subscribe with narrow selectors so per-frame flight snapshots only
 * re-render the HUD panels that read them.
 */
export const useSimStore = create<SimState>()((...args) => ({
  ...createFlightSlice(...args),
  ...createEnvironmentSlice(...args),
  ...createTaskSlice(...args),
  ...createHudSlice(...args),
}));

export type { SimState } from "./types";
export type { CameraMode, SelectionKind } from "./hudSlice";
