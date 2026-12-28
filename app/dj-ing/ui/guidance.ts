/**
 * What "3. You're not a DJ" says about the two records: which one is wrong, tempo or phase, and which way
 * to correct it. It tells; it never moves anything. Tempo comes from the pitch faders, phase from where
 * the beats are heard, so they are two separate lines.
 */

import { LOCK_BEATS } from "../engine/beat.ts";
import type { PairReading } from "./readings.ts";

export type Tone = "good" | "near" | "off" | "idle";
export type Line = { text: string; tone: Tone; hint: string };
export type Guidance = {
  tempo: Line;
  phase: Line;
  /** The phase in ms, signed, for the eye only (it changes every frame). */
  ms: string;
  lock: string;
  locked: boolean;
};

const NAME = ["A", "B"] as const;

const signedMs = (ms: number) => `${ms > 0.5 ? "+" : ms < -0.5 ? "−" : "±"}${Math.abs(Math.round(ms))} ms`;

function tempoLine(p: PairReading): Line {
  const f = NAME[p.follower];
  switch (p.tempo) {
    case null:
      return { text: "A deck is stopped", tone: "idle", hint: "" };
    case "matched":
      return { text: "Matched", tone: "good", hint: "" };
    case "slightly-fast":
      return { text: `${f} is slightly fast`, tone: "near", hint: "pitch fader away from you, a touch" };
    case "fast":
      return { text: `${f} is fast`, tone: "off", hint: "pitch fader away from you" };
    case "slightly-slow":
      return { text: `${f} is slightly slow`, tone: "near", hint: "pitch fader towards you, a touch" };
    case "slow":
      return { text: `${f} is slow`, tone: "off", hint: "pitch fader towards you" };
  }
}

function phaseLine(p: PairReading): Line {
  const f = NAME[p.follower];
  if (p.phaseMs === null) {
    const held = p.hands[p.follower] ? f : NAME[p.leader];
    return { text: `${held} is held`, tone: "idle", hint: "let go to compare" };
  }
  if (p.half) return { text: `${f} is half a beat out`, tone: "off", hint: "push it or hold it back" };
  const behind = p.phaseMs < 0;
  const bars = p.bars ? `downbeats ${p.bars} beat${p.bars > 1 ? "s" : ""} apart` : "";
  switch (p.alignment) {
    case "tight":
      return { text: "Tight", tone: "good", hint: bars };
    case "acceptable":
      return behind
        ? { text: `${f} is a touch behind, push it`, tone: "near", hint: "push the label" }
        : { text: `${f} is a touch ahead, slow it`, tone: "near", hint: "a finger on the platter edge" };
    default:
      return behind
        ? { text: `${f} is behind, push it`, tone: "off", hint: "push the label or the platter edge" }
        : { text: `${f} is ahead, slow it down`, tone: "off", hint: "drag a finger on the platter edge" };
  }
}

const IDLE: Guidance = {
  tempo: { text: "Drop both needles in the music to compare them", tone: "idle", hint: "" },
  phase: { text: "", tone: "idle", hint: "" },
  ms: "",
  lock: "",
  locked: false,
};

export function guidance(p: PairReading | null): Guidance {
  if (!p) return IDLE;
  const handsOn = p.hands[0] || p.hands[1];
  return {
    tempo: tempoLine(p),
    phase: phaseLine(p),
    ms: p.phaseMs === null ? "" : signedMs(p.phaseMs),
    lock: p.locked ? "Locked" : handsOn ? "" : p.count > 0 ? `${p.count} of ${LOCK_BEATS} beats tight` : "",
    locked: p.locked,
  };
}
