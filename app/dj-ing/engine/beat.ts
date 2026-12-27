/**
 * What "aligned" means, as pure functions. Tempo and phase are separate questions: equal BPM with offset
 * beats is not aligned, and aligned beats at slightly different BPM drift apart.
 */

import { RPM, type Speed } from "./types.ts";

export const TIGHT_MS = 10;
export const ACCEPTABLE_MS = 25;
export const LOCK_BEATS = 32;

/** A deck as the beat maths sees it: where it is in the track, its beatgrid, and how fast it plays. */
export type BeatDeck = { sec: number; bpm: number; firstDownbeatSec: number; rate: number };

/** The tempo you hear: the track's tempo at 0% pitch times the speed it plays at. */
export const effectiveBpm = (bpm: number, rate: number) => bpm * rate;

/** Beats elapsed since the first downbeat (fractional), at a position in the track. */
export const beatsAt = (sec: number, bpm: number, firstDownbeatSec: number) => ((sec - firstDownbeatSec) * bpm) / 60;

/** Below this rate a deck isn't playing forwards in any useful sense, and has no phase. */
const MIN_RATE = 0.05;

/**
 * Signed distance, in real milliseconds, between the nearest beats of A and B. Positive: B's beat comes
 * first (B is ahead, slow it). Negative: B is behind (push it). Null when either deck isn't playing.
 */
export function phaseErrorMs(a: BeatDeck, b: BeatDeck): number | null {
  if (a.rate < MIN_RATE || b.rate < MIN_RATE) return null;
  const periodA = 60 / (a.bpm * a.rate);
  const periodB = 60 / (b.bpm * b.rate);
  const beatA = beatsAt(a.sec, a.bpm, a.firstDownbeatSec);
  const beatB = beatsAt(b.sec, b.bpm, b.firstDownbeatSec);
  // real time since each deck's last beat
  const sinceA = (beatA - Math.floor(beatA)) * periodA;
  const sinceB = (beatB - Math.floor(beatB)) * periodB;
  const period = (periodA + periodB) / 2;
  let error = sinceB - sinceA;
  error -= period * Math.floor(error / period + 0.5);
  return error * 1000;
}

export type Alignment = "tight" | "acceptable" | "off";

export function classify(phaseMs: number): Alignment {
  const size = Math.abs(phaseMs);
  return size <= TIGHT_MS ? "tight" : size <= ACCEPTABLE_MS ? "acceptable" : "off";
}

/**
 * Locked: tight for 32 consecutive beats with no hand on either deck. Feed it every frame; a beat counts
 * once it has passed with every sample tight and hands-free. A jump in the beat count (needle drop,
 * scratch backwards) starts again.
 */
export class LockDetector {
  private beat = Number.NaN;
  private clean = false;
  count = 0;

  update(beatIndex: number, phaseMs: number | null, handOn: boolean): { count: number; locked: boolean } {
    const ok = phaseMs !== null && !handOn && Math.abs(phaseMs) <= TIGHT_MS;
    if (beatIndex !== this.beat) {
      if (beatIndex === this.beat + 1) this.count = this.clean ? this.count + 1 : 0;
      else this.count = 0;
      this.beat = beatIndex;
      this.clean = true;
    }
    if (!ok) {
      this.clean = false;
      this.count = 0;
    }
    return { count: this.count, locked: this.count >= LOCK_BEATS };
  }

  reset(): void {
    this.beat = Number.NaN;
    this.count = 0;
    this.clean = false;
  }
}

// ── tempo ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Tempos within this fraction count as matched. 0.05% drifts 30 ms a minute: about 7 ms over 32 beats at
 * 128 BPM, so a lock is still within reach.
 */
export const TEMPO_MATCHED = 0.0005;
/** Up to this a tempo is only slightly off (0.5%: a few millimetres of fader on ±8). */
export const TEMPO_SLIGHT = 0.005;

/** A deck's switches, as far as its speed goes. */
export type DeckSpeed = { power: boolean; running: boolean; speed: Speed; pitch: number };

/**
 * The speed a deck is set to play a record at: its motor's target (speed button and pitch fader) over the
 * record's own speed. 0 when the motor is off or stopped. This is what the pitch fader decides, so a hand
 * nudging the platter doesn't change it.
 */
export function setSpeed(deck: DeckSpeed, recordRpm: 33 | 45): number {
  if (!deck.power || !deck.running) return 0;
  return (RPM[deck.speed] * (1 + deck.pitch)) / RPM[recordRpm];
}

/** How much faster the follower's tempo is than the leader's, as a fraction (0.01: 1% fast). */
export const tempoOffset = (leaderBpm: number, followerBpm: number) => followerBpm / leaderBpm - 1;

/** The drift a tempo offset makes, in real milliseconds a minute: 0.1% is about 60 ms a minute. */
export const driftMsPerMinute = (offset: number) => offset * 60000;

export type Tempo = "matched" | "slightly-fast" | "fast" | "slightly-slow" | "slow";

export function judgeTempo(offset: number): Tempo {
  const size = Math.abs(offset);
  if (size <= TEMPO_MATCHED) return "matched";
  if (size <= TEMPO_SLIGHT) return offset > 0 ? "slightly-fast" : "slightly-slow";
  return offset > 0 ? "fast" : "slow";
}

// ── who follows whom ──────────────────────────────────────────────────────────────────────────────────

/**
 * Which deck is matched to which. The record whose needle went down last follows the one already playing,
 * as a DJ brings the next record in against the one on air. Before either has dropped, B follows A. A hand
 * holding or cueing a record doesn't change it; only the needle does.
 */
export class Roles {
  follower: 0 | 1 = 1;
  private was: [boolean, boolean] = [false, false];

  update(needles: readonly [boolean, boolean]): 0 | 1 {
    for (const i of [0, 1] as const) {
      const other = (1 - i) as 0 | 1;
      if (needles[i] && !this.was[i] && this.was[other] && needles[other]) this.follower = i;
    }
    this.was = [needles[0], needles[1]];
    return this.follower;
  }
}

/**
 * How many beats apart the two downbeats are once the beats line up: 0 when bar sits on bar, 1 a beat
 * apart either way, 2 half a bar. Each deck's beats count from its first downbeat, four to a bar.
 */
export function barOffset(leaderBeats: number, followerBeats: number): 0 | 1 | 2 {
  const d = (((Math.round(followerBeats - leaderBeats) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  return d === 3 ? 1 : d;
}
