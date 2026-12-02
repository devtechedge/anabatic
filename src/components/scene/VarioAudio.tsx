"use client";

import { useFrame } from "@react-three/fiber";
import { useSimStore } from "@/store";
import { setVario } from "@/components/flight/varioAudio";

/** Drives the synthesized vario tone from ground-referenced climb rate. */
export default function VarioAudio() {
  useFrame(() => {
    const { flight, varioMuted } = useSimStore.getState();
    setVario(flight?.verticalSpeedMs ?? 0, varioMuted);
  });
  return null;
}
