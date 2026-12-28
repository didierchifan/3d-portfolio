/**
 * The screen's view of a deck. The worklet renders ahead of the speakers and reports what it rendered,
 * stamped with audio time; the screen asks for the moment the listener is hearing now. Snapshots are kept
 * for a while, so that moment is almost always between two of them and is interpolated, not guessed.
 * Pure: the caller supplies the times.
 */

import type { DeckSnapshot } from "./types.ts";

export type DeckState = Omit<DeckSnapshot, "type">;

const CAPACITY = 64; // ≈ 380 ms of snapshots at one per 6 ms

export class SnapshotTrack {
  private ring: DeckState[] = [];
  private next = 0;

  push(snapshot: DeckState): void {
    if (this.ring.length < CAPACITY) this.ring.push(snapshot);
    else this.ring[this.next] = snapshot;
    this.next = (this.next + 1) % CAPACITY;
  }

  clear(): void {
    this.ring = [];
    this.next = 0;
  }

  get latest(): DeckState | null {
    if (!this.ring.length) return null;
    return this.ring[(this.next - 1 + this.ring.length) % this.ring.length];
  }

  /**
   * The state at audio time `time`. `grooveRate` is source frames per second of groove (the file's sample
   * rate), to extrapolate t past the newest snapshot. `maxJump` is the largest t step that is still motion,
   * not the locked groove looping back a turn.
   */
  at(time: number, grooveRate: number, maxJump = Infinity): DeckState | null {
    const n = this.ring.length;
    if (!n) return null;
    const oldest = n < CAPACITY ? 0 : this.next;
    let before: DeckState | null = null;
    let after: DeckState | null = null;
    for (let i = 0; i < n; i++) {
      const s = this.ring[(oldest + i) % n];
      if (s.time <= time) before = s;
      else {
        after = s;
        break;
      }
    }
    if (!before) return { ...(after as DeckState) };
    if (!after) return extrapolate(before, time, grooveRate);
    const u = (time - before.time) / (after.time - before.time);
    if (Math.abs(after.t - before.t) > maxJump) return u < 0.5 ? { ...before } : { ...after };
    const lerp = (a: number, b: number) => a + (b - a) * u;
    return {
      ...before,
      time,
      t: lerp(before.t, after.t),
      rate: lerp(before.rate, after.rate),
      wp: lerp(before.wp, after.wp),
      wr: lerp(before.wr, after.wr),
      thetaP: lerp(before.thetaP, after.thetaP),
      thetaR: lerp(before.thetaR, after.thetaR),
    };
  }
}

function extrapolate(s: DeckState, time: number, grooveRate: number): DeckState {
  const dt = time - s.time;
  return {
    ...s,
    time,
    t: s.needle ? s.t + s.rate * grooveRate * dt : s.t,
    thetaP: s.thetaP + s.wp * dt,
    thetaR: s.thetaR + s.wr * dt,
  };
}
