"use client";

import dynamic from "next/dynamic";

// The whole experience is client-side: WebGL, Zustand and the flight model
// never run on the server (BRIEF.md section 7).
const Experience = dynamic(() => import("@/components/Experience"), {
  ssr: false,
  loading: () => (
    <div className="boot-fallback" role="status">
      <span className="boot-fallback__title">ANABATIC</span>
      <span className="boot-fallback__hint">preparing the range</span>
    </div>
  ),
});

export default function Page() {
  return (
    <main>
      <Experience />
    </main>
  );
}
