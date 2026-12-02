"use client";

import { AIRSTRIP_ELEVATION, AIRSTRIP_LENGTH, AIRSTRIP_WIDTH, WIND } from "@/lib/soar/constants";
import { useSimStore } from "@/store";

const RAD_TO_DEG = 180 / Math.PI;

/**
 * Live spec pin, BRIEF.md section 6. Clicking the glider pins AoA, G,
 * glide ratio, airspeed; clicking the airstrip pins elevation, length and
 * wind. Esc closes. Lives outside the HUD so it stays readable if the
 * HUD itself is hidden.
 */
export default function SelectionPanel() {
  const selection = useSimStore((state) => state.selection);
  const flight = useSimStore((state) => state.flight);
  const windSurfaceMs = useSimStore((state) => state.windSurfaceMs);

  if (!selection) return null;

  if (selection === "airstrip") {
    return (
      <div className="selection" data-testid="selection-airstrip">
        <header>
          <span className="selection__title">Airstrip</span>
          <CloseButton />
        </header>
        <div className="hud__row"><span className="hud__row-label">Elevation</span><span className="hud__row-value">{AIRSTRIP_ELEVATION} m</span></div>
        <div className="hud__row"><span className="hud__row-label">Length</span><span className="hud__row-value">{AIRSTRIP_LENGTH} m</span></div>
        <div className="hud__row"><span className="hud__row-label">Width</span><span className="hud__row-value">{AIRSTRIP_WIDTH} m</span></div>
        <div className="hud__row"><span className="hud__row-label">Wind</span><span className="hud__row-value">{windSurfaceMs.toFixed(1)} m/s from {WIND.directionFromDeg}°</span></div>
      </div>
    );
  }

  const airspeedKmh = (flight?.airspeedMs ?? 0) * 3.6;
  const sink = -(flight?.verticalSpeedMs ?? 0);
  const horizontal = Math.hypot(flight?.velocityAir.x ?? 0, flight?.velocityAir.z ?? 0);
  const glide = sink > 0.05 ? Math.min(99, horizontal / sink).toFixed(1) : "-";

  return (
    <div className="selection" data-testid="selection-glider">
      <header>
        <span className="selection__title">Glider</span>
        <CloseButton />
      </header>
      <div className="hud__row"><span className="hud__row-label">AoA</span><span className="hud__row-value">{((flight?.aoaRad ?? 0) * RAD_TO_DEG).toFixed(1)}°</span></div>
      <div className="hud__row"><span className="hud__row-label">G</span><span className="hud__row-value">{(flight?.loadFactor ?? 1).toFixed(2)}</span></div>
      <div className="hud__row"><span className="hud__row-label">Glide ratio</span><span className="hud__row-value">{glide}</span></div>
      <div className="hud__row"><span className="hud__row-label">Airspeed</span><span className="hud__row-value">{airspeedKmh.toFixed(0)} km/h</span></div>
    </div>
  );
}

function CloseButton() {
  return (
    <button
      type="button"
      className="selection__close"
      aria-label="close selection"
      onClick={() => useSimStore.getState().setSelection(null)}
    >
      ×
    </button>
  );
}
