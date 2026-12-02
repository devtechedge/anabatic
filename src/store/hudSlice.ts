import { CHUNK_PROGRESS_TOTAL } from "@/lib/soar/constants";
import type { StateCreator } from "zustand";
import type { SimState } from "./types";

/** C order for the C key, BRIEF.md section 6. */
export type CameraMode = "chase" | "cockpit" | "wing" | "free";

/** Live spec pin: clicking the glider or the airstrip, Esc closes. */
export type SelectionKind = "glider" | "airstrip" | null;

const CAMERA_ORDER: readonly CameraMode[] = ["chase", "cockpit", "wing", "free"];

/**
 * Presentation state: what the HUD shows, never what the physics does.
 * chunksReady carries the real terrain build progress the loading overlay
 * displays (0 of 49, BRIEF.md section 9).
 */
export interface HudSlice {
  cameraMode: CameraMode;
  hudVisible: boolean;
  varioMuted: boolean;
  thermalOverlay: boolean;
  selection: SelectionKind;
  /** Terrain chunks meshed so far, 0..CHUNK_PROGRESS_TOTAL. */
  chunksReady: number;
  /** True when WebGL2 is missing, so the poster panel takes over. */
  webglMissing: boolean;
  cycleCamera: () => void;
  toggleHud: () => void;
  toggleVarioMuted: () => void;
  toggleThermalOverlay: () => void;
  setSelection: (selection: SelectionKind) => void;
  setChunksReady: (count: number) => void;
  setWebglMissing: (missing: boolean) => void;
}

export const createHudSlice: StateCreator<SimState, [], [], HudSlice> = (set) => ({
  cameraMode: "chase",
  hudVisible: true,
  varioMuted: false,
  thermalOverlay: false,
  selection: null,
  chunksReady: 0,
  webglMissing: false,
  cycleCamera: () =>
    set((state) => {
      const index = CAMERA_ORDER.indexOf(state.cameraMode);
      const next = CAMERA_ORDER[(index + 1) % CAMERA_ORDER.length];
      return { cameraMode: next ?? "chase" };
    }),
  toggleHud: () => set((state) => ({ hudVisible: !state.hudVisible })),
  toggleVarioMuted: () => set((state) => ({ varioMuted: !state.varioMuted })),
  toggleThermalOverlay: () => set((state) => ({ thermalOverlay: !state.thermalOverlay })),
  setSelection: (selection) => set({ selection }),
  setChunksReady: (count) =>
    set({ chunksReady: Math.min(Math.max(Math.trunc(count), 0), CHUNK_PROGRESS_TOTAL) }),
  setWebglMissing: (webglMissing) => set({ webglMissing }),
});
