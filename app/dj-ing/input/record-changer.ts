/**
 * Changing a record, the way a DJ does it: the arm goes home (if the record was playing, the music stops
 * there and then), the old record goes back into its sleeve in the crate, the new one comes out of its
 * sleeve and is laid on the platter, and the needle is left to the DJ. One deck changes while the other
 * plays on: the new record's sound is fetched and decoded while the records are in the air, off the audio
 * thread, and nothing at all is sent to the other deck.
 *
 * Pure sequencing: no DOM, no three.js. The scene draws the records in the air from `discs()`, placing
 * each anchor in the booth; the booth's clock calls `tick` once per frame, after the controllers.
 */

import type { VinylRecord } from "../engine/types.ts";
import type { HeardDeck } from "./deck-controller.ts";

/** Where a record can be: in its sleeve, in the sleeve held up over the crate, over or on a platter. */
export type Anchor =
  | { at: "slot"; id: string }
  | { at: "presented" }
  | { at: "hover"; deck: 0 | 1; yaw: number }
  | { at: "platter"; deck: 0 | 1; yaw: number };

/** A record the scene draws itself, going from one anchor to another (or resting at one: duration 0). */
export type Disc = {
  record: VinylRecord;
  from: Anchor;
  to: Anchor;
  /** Seconds on the booth's clock. */
  start: number;
  duration: number;
  /** The record's waveform peaks, for its grooves, once known. */
  peaks: unknown;
};

/** How long each move takes, seconds. */
export const CHANGE = {
  /** The old record, from the platter back into its sleeve. */
  out: 0.95,
  /** The new record leaves its sleeve this long after the old one has left the platter. */
  inDelay: 0.4,
  /** The new record, from its sleeve to just over the platter. */
  in: 0.9,
  /** Laid down onto the slipmat. */
  land: 0.25,
  /** The longest the scene waits to hear the new record on the platter before handing over anyway. */
  settle: 1,
} as const;

/** The angle (on screen) a new record is laid down at: its label upright for the DJ. */
export const LAND_YAW = 0;

/** What the changer needs from a deck: its record, and the three things done to it. */
export type ChangerDeck<P> = {
  readonly current: { record: VinylRecord; peaks?: unknown } | null;
  readonly loading: VinylRecord | null;
  prepare(record: VinylRecord, signal: AbortSignal): Promise<P>;
  /** Lays the prepared record on the platter at angle `theta` (radians, the engine's sense). */
  put(prepared: P, theta: number): void;
  unload(): void;
};

/** What it needs from the deck's controller: the tonearm. */
export type ChangerArm = {
  readonly resting: boolean;
  readonly returning: boolean;
  readonly hand: boolean;
  returnArm(heard: HeardDeck): void;
};

/** The deck as heard this frame. */
export type ChangerView = (HeardDeck & { loaded: boolean; thetaR: number }) | null;

type Step = "arm" | "fly" | "hover" | "land" | "settle";

type Change<P> = {
  deck: 0 | 1;
  record: VinylRecord;
  from: Anchor;
  step: Step;
  since: number;
  flyAt: number;
  prepared: P | null;
  peaks: unknown;
  failed: boolean;
  abort: AbortController;
};

const TAU = 2 * Math.PI;
/** The on-screen angle of a record turned to θ (the turntable draws it at −θ). */
const yawOf = (view: ChangerView) => (view ? -(view.thetaR - TAU * Math.floor(view.thetaR / TAU)) : 0);

export class RecordChanger<P extends { peaks?: unknown }> {
  private changes: [Change<P> | null, Change<P> | null] = [null, null];
  /** Old records on their way back to their sleeves. */
  private going: Disc[] = [];
  private listeners = new Set<() => void>();
  private now = 0;
  private readonly decks: [ChangerDeck<P>, ChangerDeck<P>];
  private readonly arms: [ChangerArm, ChangerArm];
  private readonly onError?: (error: Error) => void;

  constructor(decks: [ChangerDeck<P>, ChangerDeck<P>], arms: [ChangerArm, ChangerArm], onError?: (error: Error) => void) {
    this.decks = decks;
    this.arms = arms;
    this.onError = onError;
  }

  /** Discrete changes only: a change began or ended, a record went home. Never per frame. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    this.cached = null;
    for (const listener of this.listeners) listener();
  }

  /** discs() only changes when the changer emits, so the scene's per-frame reads share one list. */
  private cached: Disc[] | null = null;

  /** A record is being changed on this deck. */
  busy(deck: 0 | 1): boolean {
    return this.changes[deck] !== null || this.decks[deck].loading !== null;
  }

  /** The record a deck has, or is getting. */
  target(deck: 0 | 1): VinylRecord | null {
    return this.changes[deck]?.record ?? this.decks[deck].loading ?? this.decks[deck].current?.record ?? null;
  }

  /** The deck a record is on or heading for. */
  deckOf(id: string): 0 | 1 | null {
    if (this.target(0)?.id === id) return 0;
    if (this.target(1)?.id === id) return 1;
    return null;
  }

  /** The record is in its sleeve: on no deck, heading for none, not in the air. */
  isHome(id: string): boolean {
    if (this.deckOf(id) !== null) return false;
    if (this.decks[0].current?.record.id === id || this.decks[1].current?.record.id === id) return false;
    return !this.going.some((d) => d.record.id === id);
  }

  /** The deck's own record is hidden: the scene draws the record in the air instead. */
  hidesRecord(deck: 0 | 1): boolean {
    const c = this.changes[deck];
    return c !== null && c.step !== "arm";
  }

  /**
   * Puts `record` on `deck`, taken from its sleeve in the crate (`slot`) or from the sleeve being held up
   * (`presented`). Refused while that deck is changing, or if the record isn't in its sleeve.
   */
  request(deck: 0 | 1, record: VinylRecord, from: "slot" | "presented", heard: HeardDeck): boolean {
    if (this.busy(deck) || !this.isHome(record.id)) return false;
    const abort = new AbortController();
    const change: Change<P> = {
      deck,
      record,
      from: from === "presented" ? { at: "presented" } : { at: "slot", id: record.id },
      step: "arm",
      since: this.now,
      flyAt: Infinity,
      prepared: null,
      peaks: null,
      failed: false,
      abort,
    };
    this.changes[deck] = change;
    this.decks[deck].prepare(record, abort.signal).then(
      (prepared) => {
        if (this.changes[deck] !== change) return;
        change.prepared = prepared;
        change.peaks = prepared.peaks ?? null;
        // its grooves can be drawn now
        this.emit();
      },
      (error: Error) => {
        if (abort.signal.aborted) return;
        change.failed = true;
        this.onError?.(error);
      }
    );
    const arm = this.arms[deck];
    if (!arm.resting) arm.returnArm(heard);
    this.emit();
    return true;
  }

  private step(c: Change<P>, step: Step, now: number): void {
    c.step = step;
    c.since = now;
  }

  /** Once a frame: `now` in seconds on the booth's clock, both decks as heard. */
  tick(now: number, views: [ChangerView, ChangerView]): void {
    this.now = now;
    let changed = false;
    const before = this.going.length;
    this.going = this.going.filter((d) => now < d.start + d.duration);
    if (this.going.length !== before) changed = true;

    for (const deck of [0, 1] as const) {
      const c = this.changes[deck];
      if (!c) continue;
      const view = views[deck];
      switch (c.step) {
        case "arm": {
          const arm = this.arms[deck];
          if (!arm.resting) {
            // keep sending it home: a hand that let go half way, a needle dropped in the meantime
            if (!arm.returning && !arm.hand) arm.returnArm(view);
            break;
          }
          const old = this.decks[deck].current;
          if (old) {
            this.going.push({
              record: old.record,
              from: { at: "platter", deck, yaw: yawOf(view) },
              to: { at: "slot", id: old.record.id },
              start: now,
              duration: CHANGE.out,
              peaks: old.peaks ?? null,
            });
            this.decks[deck].unload();
          }
          c.flyAt = now + (old ? CHANGE.inDelay : 0);
          this.step(c, "fly", now);
          changed = true;
          break;
        }
        case "fly":
          if (now >= c.flyAt + CHANGE.in) {
            this.step(c, "hover", now);
            changed = true;
          }
          break;
        case "hover":
          if (c.failed) {
            // its sound never came: back into its sleeve, the platter stays bare
            this.going.push({
              record: c.record,
              from: { at: "hover", deck, yaw: LAND_YAW },
              to: { at: "slot", id: c.record.id },
              start: now,
              duration: CHANGE.out,
              peaks: c.peaks,
            });
            this.changes[deck] = null;
            changed = true;
          } else if (c.prepared) {
            this.step(c, "land", now);
            changed = true;
          }
          break;
        case "land":
          if (now >= c.since + CHANGE.land && c.prepared) {
            this.decks[deck].put(c.prepared, -LAND_YAW);
            // its buffer belongs to the worklet now
            c.prepared = null;
            this.step(c, "settle", now);
            changed = true;
          }
          break;
        case "settle":
          if ((view?.loaded && this.decks[deck].current?.record.id === c.record.id) || now >= c.since + CHANGE.settle) {
            this.changes[deck] = null;
            changed = true;
          }
          break;
      }
    }
    if (changed) this.emit();
  }

  /** Every record the scene draws itself right now: in the air, held over a platter, or just laid down. */
  discs(): Disc[] {
    if (this.cached) return this.cached;
    const out = this.going.slice();
    for (const c of this.changes) {
      if (!c) continue;
      const hover: Anchor = { at: "hover", deck: c.deck, yaw: LAND_YAW };
      const platter: Anchor = { at: "platter", deck: c.deck, yaw: LAND_YAW };
      const disc = (from: Anchor, to: Anchor, start: number, duration: number): Disc => ({
        record: c.record,
        from,
        to,
        start,
        duration,
        peaks: c.peaks,
      });
      if (c.step === "arm") out.push(disc(c.from, c.from, c.since, 0));
      else if (c.step === "fly") out.push(disc(c.from, hover, c.flyAt, CHANGE.in));
      else if (c.step === "hover") out.push(disc(hover, hover, c.since, 0));
      else if (c.step === "land") out.push(disc(hover, platter, c.since, CHANGE.land));
      else out.push(disc(platter, platter, c.since, 0));
    }
    this.cached = out;
    return out;
  }

  /** The booth is closing: cancel every fetch and decode. */
  dispose(): void {
    for (const c of this.changes) c?.abort.abort();
    this.changes = [null, null];
    this.going = [];
    this.cached = null;
    this.listeners.clear();
  }
}
