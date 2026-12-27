/**
 * Types shared by the engine's two sides: the main thread (engine.ts) and the audio thread (the deck
 * worklet). Nothing here touches the DOM or React.
 */

import type { PhysicsConfig } from "./config.ts";

/** A record in the crate. Its sound is the audio file; bpm and firstDownbeatSec are its beatgrid. */
export type VinylRecord = {
  id: string;
  title: string;
  artist: string;
  audioSrc: string;
  /** Precomputed waveform data, plus the facts the groove needs before the audio has decoded. */
  peaksSrc: string;
  /** Exact, at 0% pitch. */
  bpm: number;
  firstDownbeatSec: number;
  /** The speed it was cut at. Played at another speed it sounds as wrong as it should. */
  rpm: 33 | 45;
  sleeveSrc?: string;
  labelColor: string;
  credit: string;
};

/** The three speeds of an SL-1200MK7: 33 and 45 buttons, both together for 78. */
export type Speed = 33 | 45 | 78;

/** Revolutions per minute of each speed button. */
export const RPM: Record<Speed, number> = { 33: 100 / 3, 45: 45, 78: 78 };

/** Angular velocity (rad/s) of a speed at 0% pitch. */
export const omegaOf = (speed: Speed) => (RPM[speed] * 2 * Math.PI) / 60;

/** Everything the deck worklet is told. Angles are radians, positive forwards (clockwise from above). */
export type DeckCommand =
  | { type: "power"; on: boolean }
  | { type: "run"; on: boolean }
  | { type: "speed"; speed: Speed }
  /** The pitch in effect: the fader's value, or exactly 0 while pitch reset is on. +0.08 = +8%. */
  | { type: "pitch"; value: number }
  /** A finger on the platter edge or the label: −1 (full drag, slower) … +1 (full push, faster). */
  | { type: "nudge"; pressure: number }
  /** A hand on the record. `drag` angles are how far the hand has turned it since the drag began. */
  | { type: "hand"; mode: "none" }
  | { type: "hand"; mode: "hold" }
  | { type: "hand"; mode: "drag"; angle: number; at: number }
  /**
   * The needle, dropped at a radius (mm from the spindle) or lifted. `force` is how it lands: 1 from a
   * hand, about 0.3 from the cue lever (the thump of surface.ts).
   */
  | { type: "needle"; down: true; radius: number; force?: number }
  | { type: "needle"; down: false }
  /**
   * A record laid on the platter, still: the slipmat brings it up to speed. `theta` is the angle it lands
   * at (the scene's flying record hands over exactly), `seed` its dust (surface.ts).
   */
  | { type: "load"; pcm: Int16Array; frames: number; sampleRate: number; rpm: 33 | 45; theta?: number; seed?: number }
  | { type: "unload" }
  | { type: "physics"; physics: PhysicsConfig };

/** What the deck worklet reports, about every 6 ms, about the moment `time` (AudioContext seconds). */
export type DeckSnapshot = {
  type: "snapshot";
  time: number;
  /** Groove position in source frames: negative in the lead-in, past the music in the run-out. */
  t: number;
  /** Speed of the groove under the needle relative to the record's own speed: 1 = as cut, −1 = backwards. */
  rate: number;
  /** Platter and record angular velocities (rad/s) and angles (rad, unwrapped). */
  wp: number;
  wr: number;
  thetaP: number;
  thetaR: number;
  needle: boolean;
  power: boolean;
  running: boolean;
  /** Frames of music on the record; 0 when the platter is bare. */
  frames: number;
};

export type DeckEvent =
  | DeckSnapshot
  /** The new record is on; `released` is the one it replaced, handed back so the main thread frees it. */
  | { type: "loaded"; frames: number; released: Int16Array | null }
  | { type: "released"; pcm: Int16Array | null };
