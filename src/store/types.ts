import type { EnvironmentSlice } from "./environmentSlice";
import type { FlightSlice } from "./flightSlice";
import type { HudSlice } from "./hudSlice";
import type { TaskSlice } from "./taskSlice";

/**
 * BRIEF.md section 7: one client-side Zustand store composed from the
 * flight, environment, task and HUD slices. Slices import this type only
 * (`import type`), so the composition stays a type-level cycle with no
 * runtime edge.
 */
export type SimState = FlightSlice & EnvironmentSlice & TaskSlice & HudSlice;
