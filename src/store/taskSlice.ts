import { DEFAULT_SEED } from "@/lib/soar/constants";
import { createTask, type TaskState } from "@/lib/soar/task";
import type { StateCreator } from "zustand";
import type { SimState } from "./types";

/** Ridge Run task state, advanced by the sim loop from BRIEF.md section 6. */
export interface TaskSlice {
  task: TaskState;
  setTask: (task: TaskState) => void;
  /** Rebuild gates for the current seed; called by R restart and new seed. */
  resetTask: () => void;
}

export const createTaskSlice: StateCreator<SimState, [], [], TaskSlice> = (set, get) => ({
  task: createTask(DEFAULT_SEED, 0),
  setTask: (task) => set({ task }),
  resetTask: () => set({ task: createTask(get().seed, 0) }),
});
