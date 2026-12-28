import type { Show } from "./ConfigPanel";

/** physics.json on knobs: what each constant means, and its display scale. */
export const PHYSICS_SHOW: Record<string, Show> = {
  startTime: { label: "start, 0 → 33⅓ (s)", scale: 1, step: 0.01 },
  brakeTime: { label: "stop, 33⅓ → 0 (s)", scale: 1, step: 0.01 },
  coastTime: { label: "power off, coast to 0 (s)", scale: 1, step: 0.5 },
  servoTime: { label: "servo settles on a new speed (ms)", scale: 1000, step: 1 },
  catchTime: { label: "released record catches up (ms)", scale: 1000, step: 1 },
  recordInertia: { label: "record ÷ platter inertia (%)", scale: 100, step: 0.1 },
  holdTime: { label: "hand stops the record (ms)", scale: 1000, step: 0.5 },
  follow: { label: "record follows a dragging hand (ms)", scale: 1000, step: 0.1 },
  jitter: { label: "pointer jitter buffer (ms)", scale: 1000, step: 0.5 },
  smooth: { label: "hand speed smoothing (ms)", scale: 1000, step: 0.1 },
  maxSpeed: { label: "fastest hand (× 33⅓)", scale: 1, step: 0.5 },
  max: { label: "full nudge (% of speed)", scale: 100, step: 0.1 },
  keyStart: { label: "held key: first pressure (%)", scale: 100, step: 1 },
  keyRamp: { label: "held key: time to full (s)", scale: 1, step: 0.01 },
  edgeTravel: { label: "edge drag for full nudge (rad)", scale: 1, step: 0.01 },
  enabled: { label: "surface noise (0 off, 1 on)", scale: 1, step: 1 },
  hissDb: { label: "groove hiss (dBFS RMS)", scale: 1, step: 0.5 },
  crackle: { label: "dust pops per second", scale: 1, step: 0.1 },
  popDb: { label: "loudest pop (dBFS)", scale: 1, step: 0.5 },
  dropDb: { label: "needle landing by hand (dBFS)", scale: 1, step: 0.5 },
};

/** mixer.json on knobs. */
export const MIXER_SHOW: Record<string, Show> = {
  phonoDbv: { label: "deck full scale on the meter, TRIM 0 (dBV)", scale: 1, step: 0.5 },
  houseDbfs: { label: "0 dBV at HOUSE leaves the speakers at (dBFS)", scale: 1, step: 0.5 },
  phonesDbfs: { label: "0 dBV at the headphones leaves at (dBFS)", scale: 1, step: 0.5 },
  volumeTaper: { label: "volume pots: gain = position ^", scale: 1, step: 0.05 },
  eqCurve: { label: "EQ cut curve (1 = even in dB)", scale: 1, step: 0.05 },
  isoCurve: { label: "isolator cut curve (1 = even in dB)", scale: 1, step: 0.05 },
  gainTime: { label: "knob glide (ms)", scale: 1000, step: 0.5 },
  meterAttack: { label: "meter rise (ms)", scale: 1000, step: 0.1 },
  meterRelease: { label: "meter fall (ms)", scale: 1000, step: 10 },
  roomDb: { label: "room under the headphones (dB)", scale: 1, step: 0.5 },
  muffleHz: { label: "headphone cup muffles above (Hz)", scale: 1, step: 10 },
  switchTime: { label: "headphones on / off fade (ms)", scale: 1000, step: 1 },
  ceilingDb: { label: "limiter ceiling (dBFS)", scale: 1, step: 0.1 },
  limiterRelease: { label: "limiter lets go in (ms)", scale: 1000, step: 5 },
};
