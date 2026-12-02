"use client";

import { WIND } from "@/lib/soar/constants";
import { useSimStore } from "@/store";
import "./hud.css";

/**
 * Flight controls, BRIEF.md section 6: wind 0 to 10 m/s, time of day
 * 06:00 to 18:00 (moves sun, light colour and thermal strength together),
 * stability-assist toggle, New seed. Every control changes real behaviour.
 */
export default function ControlsPanel() {
  const windSurfaceMs = useSimStore((state) => state.windSurfaceMs);
  const hourOfDay = useSimStore((state) => state.hourOfDay);
  const assist = useSimStore((state) => state.assist);
  const hudVisible = useSimStore((state) => state.hudVisible);
  const seed = useSimStore((state) => state.seed);

  if (!hudVisible) return null;

  const hourLabel = `${String(Math.floor(hourOfDay)).padStart(2, "0")}:${String(Math.round((hourOfDay % 1) * 60)).padStart(2, "0")}`;

  return (
    <div className="controls" data-testid="controls-panel">
      <label className="controls__row">
        <span className="controls__label">Wind <b>{windSurfaceMs.toFixed(1)}</b> m/s</span>
        <input
          type="range"
          min={0}
          max={WIND.sliderMaxMs}
          step={0.5}
          value={windSurfaceMs}
          aria-label="surface wind metres per second"
          onChange={(event) => useSimStore.getState().setWindSurface(Number(event.target.value))}
        />
      </label>
      <label className="controls__row">
        <span className="controls__label">Time <b>{hourLabel}</b></span>
        <input
          type="range"
          min={6}
          max={18}
          step={0.25}
          value={hourOfDay}
          aria-label="time of day"
          onChange={(event) => useSimStore.getState().setHourOfDay(Number(event.target.value))}
        />
      </label>
      <label className="controls__row controls__row--inline">
        <input
          type="checkbox"
          checked={assist}
          aria-label="stability assist"
          onChange={(event) => useSimStore.getState().setAssist(event.target.checked)}
        />
        <span className="controls__label">Stability assist</span>
      </label>
      <div className="controls__row controls__row--inline">
        <button
          type="button"
          className="controls__button"
          data-testid="new-seed"
          onClick={() => useSimStore.getState().newWorld()}
        >
          New seed
        </button>
        <span className="controls__label controls__seed">seed {seed}</span>
      </div>
    </div>
  );
}
