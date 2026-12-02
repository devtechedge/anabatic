/**
 * Vario audio, BRIEF.md section 6: a Web Audio oscillator tone, 300 Hz at
 * 0 m/s climb rising linearly to 900 Hz at +5 m/s, starting on first user
 * gesture, muted with M. No sample files: the tone is synthesized.
 */

const FREQ_MIN_HZ = 300;
const FREQ_MAX_HZ = 900;
const CLIMB_FULL_SCALE_MS = 5;
const GAIN_LEVEL = 0.055;

let context: AudioContext | null = null;
let oscillator: OscillatorNode | null = null;
let gainNode: GainNode | null = null;

/** Call inside any user-gesture handler; creates and resumes the context. */
export function unlockAudio(): void {
  try {
    if (!context) {
      const Ctor =
        typeof window !== "undefined" && typeof window.AudioContext !== "undefined"
          ? window.AudioContext
          : null;
      if (!Ctor) return;
      context = new Ctor();
      oscillator = context.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.value = FREQ_MIN_HZ;
      gainNode = context.createGain();
      gainNode.gain.value = 0;
      oscillator.connect(gainNode);
      gainNode.connect(context.destination);
      oscillator.start();
    }
    if (context.state === "suspended") {
      void context.resume();
    }
  } catch {
    // No audio device: the sim simply stays silent.
    context = null;
    oscillator = null;
    gainNode = null;
  }
}

/** Per-frame update: pitch tracks climb rate, muted silences output. */
export function setVario(climbMs: number, muted: boolean): void {
  if (!context || !oscillator || !gainNode) return;
  const climb = Math.min(Math.max(climbMs, 0), CLIMB_FULL_SCALE_MS);
  const frequency = FREQ_MIN_HZ + (climb / CLIMB_FULL_SCALE_MS) * (FREQ_MAX_HZ - FREQ_MIN_HZ);
  const now = context.currentTime;
  try {
    oscillator.frequency.setTargetAtTime(frequency, now, 0.05);
    gainNode.gain.setTargetAtTime(muted ? 0 : GAIN_LEVEL, now, 0.03);
  } catch {
    // Context closed mid-flight; ignore.
  }
}
