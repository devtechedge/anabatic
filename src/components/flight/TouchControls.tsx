"use client";

import { useEffect, useRef, useState } from "react";
import { useSimStore } from "@/store";
import "./touch.css";

/**
 * Touch controls, BRIEF.md section 6: virtual stick (pitch/roll) plus
 * airbrake and camera buttons, 44 px minimum targets. Shown on touch
 * devices; keyboard remains fully functional.
 */
export default function TouchControls() {
  const [enabled, setEnabled] = useState(false);
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const activePointerRef = useRef<number | null>(null);

  useEffect(() => {
    const mobile =
      typeof window !== "undefined" &&
      (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768);
    setEnabled(mobile);
  }, []);

  if (!enabled) return null;

  const setStick = (x: number, y: number) => {
    const knob = knobRef.current;
    if (knob) knob.style.transform = `translate(${x * 44}px, ${y * 44}px)`;
    // Stick up = pull (pitch +1); stick right = roll right (+1).
    useSimStore.getState().setControls({ roll: x, pitch: -y });
  };

  const resetStick = () => {
    const knob = knobRef.current;
    if (knob) knob.style.transform = "translate(0px, 0px)";
    useSimStore.getState().setControls({ roll: 0, pitch: 0 });
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== event.pointerId) return;
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = (event.clientX - cx) / (rect.width / 2);
    const dy = (event.clientY - cy) / (rect.height / 2);
    const clamp = (v: number) => Math.min(Math.max(v, -1), 1);
    const x = clamp(dx);
    const y = clamp(dy);
    const mag = Math.hypot(x, y);
    const scale = mag > 1 ? 1 / mag : 1;
    setStick(x * scale, y * scale);
  };

  return (
    <div className="touch" aria-label="touch controls">
      <div
        ref={baseRef}
        className="touch__stick"
        onPointerDown={(event) => {
          event.preventDefault();
          activePointerRef.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => {
          activePointerRef.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
          resetStick();
        }}
        onPointerCancel={resetStick}
      >
        <div ref={knobRef} className="touch__knob" />
      </div>

      <div className="touch__actions">
        <button
          type="button"
          className="touch__button touch__button--brake"
          aria-label="airbrakes"
          onPointerDown={(event) => {
            event.preventDefault();
            useSimStore.getState().setControls({ airbrake: true });
          }}
          onPointerUp={() => useSimStore.getState().setControls({ airbrake: false })}
          onPointerLeave={() => useSimStore.getState().setControls({ airbrake: false })}
        >
          Brake
        </button>
        <button
          type="button"
          className="touch__button"
          aria-label="cycle camera"
          onClick={() => useSimStore.getState().cycleCamera()}
        >
          Cam
        </button>
        <button
          type="button"
          className="touch__button"
          aria-label="pause"
          onClick={() => useSimStore.getState().togglePause()}
        >
          Pause
        </button>
      </div>
    </div>
  );
}
