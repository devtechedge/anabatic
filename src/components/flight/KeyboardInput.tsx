"use client";

import { useEffect } from "react";
import { useSimStore } from "@/store";
import { unlockAudio } from "./varioAudio";

/**
 * Keyboard controls, BRIEF.md section 6:
 * Arrow Up/Down elevator, Arrow Left/Right ailerons, A/D rudder,
 * Space airbrakes, C cycle camera, P pause, R restart run, T thermal
 * overlay, M vario mute, H hide HUD, Esc close selection.
 */
const CONTROL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "a",
  "d",
  "A",
  "D",
  " ",
]);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export default function KeyboardInput() {
  useEffect(() => {
    const pressed = new Set<string>();

    const syncControls = () => {
      const store = useSimStore.getState();
      const has = (key: string) => pressed.has(key);
      store.setControls({
        pitch: (has("ArrowUp") ? 1 : 0) - (has("ArrowDown") ? 1 : 0),
        roll: (has("ArrowRight") ? 1 : 0) - (has("ArrowLeft") ? 1 : 0),
        yaw: ((has("d") || has("D")) ? 1 : 0) - ((has("a") || has("A")) ? 1 : 0),
        airbrake: has(" "),
      });
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      // Any key press is a user gesture; unlock Web Audio once.
      unlockAudio();

      const key = event.key;

      if (CONTROL_KEYS.has(key)) {
        event.preventDefault();
        pressed.add(key);
        syncControls();
        return;
      }

      if (event.repeat) return;

      const store = useSimStore.getState();
      switch (key.toLowerCase()) {
        case "c":
          store.cycleCamera();
          break;
        case "p":
          store.togglePause();
          break;
        case "r":
          store.restartRun();
          store.resetTask();
          break;
        case "t":
          store.toggleThermalOverlay();
          break;
        case "m":
          store.toggleVarioMuted();
          break;
        case "h":
          store.toggleHud();
          break;
        case "escape":
          store.setSelection(null);
          break;
        default:
          break;
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const key = event.key;
      if (CONTROL_KEYS.has(key)) {
        event.preventDefault();
        pressed.delete(key);
        syncControls();
      }
    };

    const onBlur = () => {
      pressed.clear();
      syncControls();
    };

    const onPointerDown = () => unlockAudio();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pointerdown", onPointerDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  return null;
}
