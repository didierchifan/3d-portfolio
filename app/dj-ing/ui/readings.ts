/**
 * Everything the overlay reads off the two decks, worked out once per frame from the moment being heard:
 * each deck's live BPM and the speed its waveform scrolls at, and, with both needles in the music, which
 * deck follows which, their tempo and phase, and the lock. Plain numbers in, plain numbers out: no DOM,
 * no React, so it is tested on its own. The displays only draw what it says.
 */

import { omegaOf } from "../engine/types.ts";
import {
  type Alignment,
  LockDetector,
  Roles,
  type Tempo,
  barOffset,
  beatsAt,
  classify,
  effectiveBpm,
  judgeTempo,
  phaseErrorMs,
  tempoOffset,
} from "../engine/beat.ts";

/** A deck as the overlay needs it, this frame. Null for a bare platter or no audio yet. */
export type DeckInput = {
  bpm: number;
  firstDownbeatSec: number;
  durationSec: number;
  rpm: 33 | 45;
  /** Track position and record speed at the moment being heard. */
  sec: number;
  rate: number;
  /** Platter angular velocity, rad/s. */
  wp: number;
  needle: boolean;
  /** The speed the motor is set to (setSpeed): the pitch fader's tempo, whatever a hand does. */
  setSpeed: number;
  /** A hand or a key on the record or the platter. */
  handsOn: boolean;
};

export type DeckReading = {
  /** Track BPM × the record's speed, smoothed over about a fifth of a second so the digits can be read. */
  bpm: number;
  /** How much a waveform stretches: the platter's speed over the record's own (a held record keeps it). */
  waveSpeed: number;
};

export type PairReading = {
  leader: 0 | 1;
  follower: 0 | 1;
  /** Real ms between the nearest beats: positive, the follower is ahead. Null while either is held still. */
  phaseMs: number | null;
  alignment: Alignment | null;
  /** The beats are near half a beat apart: "behind" and "ahead" mean little there. */
  half: boolean;
  /** Downbeats apart once the beats line up (barOffset). */
  bars: 0 | 1 | 2;
  /** The follower's set tempo against the leader's (0.01: 1% fast); null while either motor is stopped. */
  tempoOffset: number | null;
  tempo: Tempo | null;
  hands: [boolean, boolean];
  /** Tight beats in a row with no hands, and whether that makes a lock (32). */
  count: number;
  locked: boolean;
};

/** Time constant of the BPM readout's smoothing, s. */
export const BPM_SMOOTHING = 0.2;
/** The waveform's stretch stays within these, so a stopping deck doesn't fill the screen with one beat. */
export const WAVE_SPEED = { min: 0.25, max: 2.5 } as const;
/** Beyond this share of a beat, the two are about half a beat apart. */
const HALF_BEAT = 0.35;

const inMusic = (d: DeckInput) => d.needle && d.sec >= 0 && d.sec <= d.durationSec;

export class Readings {
  readonly decks: [DeckReading | null, DeckReading | null] = [null, null];
  pair: PairReading | null = null;
  private smooth: [number | null, number | null] = [null, null];
  private bpmOf: [number, number] = [0, 0];
  private readonly roles = new Roles();
  private readonly lock = new LockDetector();

  /** Call once per frame with the seconds of heard audio since the last. */
  update(dt: number, input: readonly [DeckInput | null, DeckInput | null]): void {
    const k = 1 - Math.exp(-Math.max(0, dt) / BPM_SMOOTHING);
    for (const i of [0, 1] as const) {
      const d = input[i];
      if (!d) {
        this.decks[i] = null;
        this.smooth[i] = null;
        continue;
      }
      // a new record starts the readout afresh
      const last = this.smooth[i];
      const rate = last === null || this.bpmOf[i] !== d.bpm ? d.rate : last + (d.rate - last) * k;
      this.smooth[i] = rate;
      this.bpmOf[i] = d.bpm;
      const speed = Math.abs(d.wp) / omegaOf(d.rpm);
      this.decks[i] = {
        bpm: effectiveBpm(d.bpm, rate),
        waveSpeed: Math.min(WAVE_SPEED.max, Math.max(WAVE_SPEED.min, speed)),
      };
    }

    const [a, b] = input;
    this.roles.update([Boolean(a?.needle), Boolean(b?.needle)]);
    if (!a || !b || !inMusic(a) || !inMusic(b)) {
      this.pair = null;
      this.lock.reset();
      return;
    }
    const follower = this.roles.follower;
    const leader = (1 - follower) as 0 | 1;
    const L = input[leader]!;
    const F = input[follower]!;
    const beatL = beatsAt(L.sec, L.bpm, L.firstDownbeatSec);
    const beatF = beatsAt(F.sec, F.bpm, F.firstDownbeatSec);
    const phaseMs = phaseErrorMs(
      { sec: L.sec, bpm: L.bpm, firstDownbeatSec: L.firstDownbeatSec, rate: L.rate },
      { sec: F.sec, bpm: F.bpm, firstDownbeatSec: F.firstDownbeatSec, rate: F.rate }
    );
    const periodMs = 60000 / effectiveBpm(L.bpm, Math.max(L.rate, 1e-6));
    const offset = L.setSpeed > 0 && F.setSpeed > 0 ? tempoOffset(L.bpm * L.setSpeed, F.bpm * F.setSpeed) : null;
    const hands: [boolean, boolean] = [a.handsOn, b.handsOn];
    const { count, locked } = this.lock.update(Math.floor(beatL), phaseMs, hands[0] || hands[1]);
    this.pair = {
      leader,
      follower,
      phaseMs,
      alignment: phaseMs === null ? null : classify(phaseMs),
      half: phaseMs !== null && Math.abs(phaseMs) > HALF_BEAT * periodMs,
      bars: barOffset(beatL, beatF),
      tempoOffset: offset,
      tempo: offset === null ? null : judgeTempo(offset),
      hands,
      count,
      locked,
    };
  }
}
