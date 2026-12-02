"use client";

import { useSimStore } from "@/store";
import { formatElapsed } from "@/lib/soar/task";
import "./hud.css";

const RAD_TO_DEG = 180 / Math.PI;

function fmt(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return "0";
  return value.toFixed(digits);
}

/**
 * Flight HUD, BRIEF.md sections 6-9. Dark-glass panels with telemetry
 * numerals; collapses to a bottom bar below 768 px. H hides it.
 */
export default function Hud() {
  const hudVisible = useSimStore((state) => state.hudVisible);
  const flight = useSimStore((state) => state.flight);
  const task = useSimStore((state) => state.task);
  const cameraMode = useSimStore((state) => state.cameraMode);
  const paused = useSimStore((state) => state.paused);
  const assist = useSimStore((state) => state.assist);
  const varioMuted = useSimStore((state) => state.varioMuted);
  const thermalOverlay = useSimStore((state) => state.thermalOverlay);
  const simTimeS = useSimStore((state) => state.simTimeS);

  if (!hudVisible) return null;

  const airspeedKmh = (flight?.airspeedMs ?? 0) * 3.6;
  const altitudeM = flight?.position.y ?? 0;
  const varioMs = flight?.verticalSpeedMs ?? 0;
  const aoaDeg = (flight?.aoaRad ?? 0) * RAD_TO_DEG;
  const bankDeg = (flight?.bankRad ?? 0) * RAD_TO_DEG;
  const loadG = flight?.loadFactor ?? 1;
  const airmassClimb = flight?.liftMs ?? 0;

  // Glide ratio: horizontal airspeed over sink; show a dash when not sinking.
  const sink = -(flight?.verticalSpeedMs ?? 0);
  const horizontal = Math.hypot(flight?.velocityAir.x ?? 0, flight?.velocityAir.z ?? 0);
  const glide = sink > 0.05 ? Math.min(99, horizontal / sink) : null;

  const varioSign = varioMs >= 0 ? "+" : "";

  return (
    <div className="hud" data-testid="hud">
      {/* Primary strip: speed, altitude, vario. */}
      <div className="hud__strip">
        <div className="hud__cell hud__cell--primary" data-testid="airspeed">
          <span className="hud__value">{fmt(airspeedKmh, 0)}</span>
          <span className="hud__label">km/h airspeed</span>
        </div>
        <div className="hud__cell hud__cell--primary" data-testid="altitude">
          <span className="hud__value">{fmt(altitudeM, 0)}</span>
          <span className="hud__label">m altitude</span>
        </div>
        <div className="hud__cell hud__cell--primary" data-testid="vario">
          <span className={`hud__value ${varioMs > 0.05 ? "hud__value--climb" : varioMs < -0.05 ? "hud__value--sink" : ""}`}>
            {varioSign}
            {fmt(varioMs, 1)}
          </span>
          <span className="hud__label">m/s vario</span>
        </div>
      </div>

      {/* Flight instruments. */}
      <div className="hud__panel hud__panel--left" aria-label="flight instruments">
        <Row label="AoA" value={`${fmt(aoaDeg, 1)}°`} />
        <Row label="Bank" value={`${fmt(bankDeg, 0)}°`} />
        <Row label="G" value={`${fmt(loadG, 2)}`} testId="load-factor" />
        <Row label="Glide" value={glide === null ? "—" : `${fmt(glide, 1)}`} />
        <Row label="Airmass" value={`${fmt(airmassClimb, 1)} m/s`} />
      </div>

      {/* Task card. */}
      <div className="hud__panel hud__panel--right" aria-label="task" data-testid="task-card">
        <Row label="Phase" value={task.phase} />
        <Row label="Gate" value={`${Math.min(task.nextGate, task.gates.length)} / ${task.gates.length}`} />
        <Row label="Time" value={formatElapsed(simTimeS)} />
        {task.lowestGateAltitudeM !== Infinity && (
          <Row label="Low gate" value={`${fmt(task.lowestGateAltitudeM, 0)} m`} />
        )}
      </div>

      {/* Mode chips. */}
      <div className="hud__chips">
        <span className="hud__chip hud__chip--mode">{cameraMode}</span>
        {paused && <span className="hud__chip hud__chip--warn">paused</span>}
        {assist && <span className="hud__chip">assist</span>}
        {thermalOverlay && <span className="hud__chip">thermals</span>}
        {varioMuted && <span className="hud__chip">muted</span>}
        {flight?.spinning && <span className="hud__chip hud__chip--warn">spin</span>}
      </div>
    </div>
  );
}

function Row({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="hud__row">
      <span className="hud__row-label">{label}</span>
      <span className="hud__row-value" data-testid={testId}>
        {value}
      </span>
    </div>
  );
}
