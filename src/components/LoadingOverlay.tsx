"use client";

import { CHUNK_PROGRESS_TOTAL } from "@/lib/soar/constants";
import { useSimStore } from "@/store";

/**
 * Amber loading overlay with the real terrain build counter (0 of 49,
 * BRIEF.md section 9). Unmounts itself the moment every chunk is meshed.
 */
export default function LoadingOverlay() {
  const ready = useSimStore((state) => state.chunksReady);
  if (ready >= CHUNK_PROGRESS_TOTAL) return null;

  const percent = Math.round((ready / CHUNK_PROGRESS_TOTAL) * 100);
  return (
    <div className="loading" role="status" data-testid="loading">
      <p className="loading__title">ANABATIC</p>
      <p className="loading__hint">building the range</p>
      <p className="loading__count" data-testid="chunk-progress">
        {ready} of {CHUNK_PROGRESS_TOTAL} chunks
      </p>
      <div className="loading__bar" aria-hidden="true">
        <span className="loading__bar-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
