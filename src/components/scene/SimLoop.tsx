"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { FlightEnv } from "@/lib/soar/flight";
import { advanceRunner, createRunner, type FlightRunner } from "@/lib/soar/flight";
import { updateTask } from "@/lib/soar/task";
import { useSimStore } from "@/store";

/**
 * Fixed-timestep simulation driver (BRIEF.md sections 5 and 7): owns the
 * runner in a ref, advances it every rendered frame with the briefed
 * 120 Hz slices, publishes each snapshot into the store, and advances
 * the task state machine. R restart and world rebuilds bump runEpoch,
 * which recreates the runner here rather than in React effects.
 */
export default function SimLoop() {
  const runnerRef = useRef<FlightRunner | null>(null);
  const epochRef = useRef(-1);
  const worldRef = useRef(-1);

  useFrame((_state, delta) => {
    const store = useSimStore.getState();

    const world = store.worldVersion;
    const epoch = store.runEpoch;

    const env: FlightEnv = {
      windSurfaceMs: store.windSurfaceMs,
      hourOfDay: store.hourOfDay,
      seed: store.seed,
      thermals: store.thermals,
      assist: store.assist,
    };

    if (!runnerRef.current || epochRef.current !== epoch || worldRef.current !== world) {
      runnerRef.current = createRunner(env);
      epochRef.current = epoch;
      worldRef.current = world;
    }

    const runner = runnerRef.current;

    // Pilot controls come from the store; the keyboard layer writes there.
    runner.input = { ...store.controls };

    if (store.paused) {
      store.publishFlight(runner.state, runner.timeS);
      return;
    }

    const previous = runner.state;
    const from = previous.position;

    const advanced = advanceRunner(runner, env, delta);
    runnerRef.current = advanced;

    const next = advanced.state;
    store.publishFlight(next, advanced.timeS);

    // Task state machine: swept-sphere gate hits, then touchdown scoring.
    const task = store.task;
    const updated = updateTask(
      task,
      from,
      next.position,
      next.contact,
      next.contactSinkMs,
      advanced.timeS,
    );
    if (updated !== task) store.setTask(updated);
  });

  return null;
}
