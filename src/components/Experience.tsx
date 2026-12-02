"use client";

import "./experience.css";

/**
 * Root of the client-side experience. M1 renders a placeholder panel; the
 * R3F Canvas, terrain and glider arrive with M2 onward.
 */
export default function Experience() {
  return (
    <div className="experience-stub" data-testid="experience">
      <p className="experience-stub__title">ANABATIC</p>
      <p className="experience-stub__hint">loading the range</p>
    </div>
  );
}
