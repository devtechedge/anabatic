"use client";

import { formatElapsed } from "@/lib/soar/task";
import { useSimStore } from "@/store";
import "./hud.css";

/**
 * Score card, BRIEF.md section 6: on task completion or crash show time,
 * lowest gate altitude and landing accuracy. R restarts; New seed
 * regenerates the world.
 */
export default function ScoreCard() {
  const task = useSimStore((state) => state.task);
  const hudVisible = useSimStore((state) => state.hudVisible);

  if (!hudVisible) return null;
  if (task.phase !== "complete" && task.phase !== "crashed") return null;

  const success = task.phase === "complete";
  const touchdown = task.touchdown;
  const lowestGate =
    task.lowestGateAltitudeM === Infinity ? null : Math.round(task.lowestGateAltitudeM);

  const restart = () => {
    const store = useSimStore.getState();
    store.restartRun();
    store.resetTask();
  };

  return (
    <div className="score" role="dialog" aria-label="score card" data-testid="score-card">
      <p className="score__title">{success ? "Ridge Run complete" : "Run crashed"}</p>
      <div className="score__rows">
        <div className="hud__row">
          <span className="hud__row-label">Time</span>
          <span className="hud__row-value">{formatElapsed(task.elapsedS)}</span>
        </div>
        <div className="hud__row">
          <span className="hud__row-label">Lowest gate</span>
          <span className="hud__row-value">{lowestGate === null ? "—" : `${lowestGate} m`}</span>
        </div>
        {touchdown && (
          <>
            <div className="hud__row">
              <span className="hud__row-label">Touchdown sink</span>
              <span className="hud__row-value">{touchdown.sinkMs.toFixed(2)} m/s</span>
            </div>
            <div className="hud__row">
              <span className="hud__row-label">Landing accuracy</span>
              <span className="hud__row-value">
                {touchdown.onAirstrip ? `${Math.round(touchdown.distanceM)} m off` : "off strip"}
              </span>
            </div>
          </>
        )}
      </div>
      <div className="score__actions">
        <button type="button" className="score__button" data-testid="restart" onClick={restart}>
          Restart (R)
        </button>
        <button
          type="button"
          className="score__button"
          data-testid="new-seed"
          onClick={() => useSimStore.getState().newWorld()}
        >
          New seed
        </button>
      </div>
    </div>
  );
}
