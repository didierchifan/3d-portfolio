/**
 * One turntable's controls on the main thread: the switches and the fader as they physically sit, the
 * tonearm and its cue lever, and held keys. It turns them into deck commands; the audio engine stays the
 * truth for everything that moves (platter, record, groove, needle position). The 3D deck, its accessible
 * HTML twin and the keyboard all drive the same controller, so they can never disagree.
 *
 * The tonearm: on its rest, hovering (lifted by the cue lever or by hand), or with the needle in the
 * groove, where the engine's groove position decides where it sits. Lowering by the cue lever takes about a
 * second, damped; a hand drop is quick. The needle meets the record only when the stylus reaches it, and
 * only over the record. Pure: no DOM, no three.js; `tick` is called once per frame.
 */

import type { PhysicsConfig } from "../engine/config.ts";
import type { DeckCommand, Speed } from "../engine/types.ts";
import { ARM, atRest, onRecord } from "./arm.ts";
import { type FaderState, pitchOf, steppedPosition } from "./fader.ts";
import { PlatterGesture, keyPressure } from "./platter.ts";

/** What the controller needs from a deck: somewhere to send commands, and whether a record is on it. */
export type DeckPort = {
  send(command: DeckCommand): void;
  readonly current: unknown;
};

/** The deck at the moment being heard, as far as the controller cares. */
export type HeardDeck = { needle: boolean; radius: number | null; running: boolean } | null;

/** The switches as they physically sit. React re-renders on these, and only these. */
export type DeckSwitches = {
  power: boolean;
  speed: Speed;
  fader: FaderState;
  cueUp: boolean;
  stylusLight: boolean;
};

export const LIFT = {
  /** Cue lever up: the arm rises in about this long (time constant, s). */
  cueRise: 0.06,
  /** Cue lever down: damped descent; the needle lands after about 1 s. */
  cueFall: 0.24,
  /** A hand lifts and drops much quicker. */
  handRise: 0.03,
  handFall: 0.035,
  /** Below this the stylus is on the record. */
  touch: 0.004,
  /** How fast the arm swings back to its rest, mm of stylus travel per second. */
  returnSpeed: 260,
  /** How hard the cue lever sets the needle down, against a hand's drop (1). */
  leverForce: 0.3,
} as const;

type Listener = () => void;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class DeckController {
  /** Hands on the platter and the record (pointer or touch). */
  readonly platter: PlatterGesture;
  private readonly deck: DeckPort;
  private physics: PhysicsConfig;
  private listeners = new Set<Listener>();
  private sw: DeckSwitches = {
    power: true,
    speed: 33,
    fader: { position: 0, range: 8, reset: false },
    cueUp: false,
    stylusLight: false,
  };
  private speedHeld = new Set<33 | 45>();

  /** Stylus height as a fraction of a full lift: 0 on the record (or sitting on the rest). */
  lift = 0;
  /** Where the stylus is (mm from the spindle) whenever it is not in the groove. */
  armRadius: number = ARM.restRadius;
  /** A hand is on the arm. */
  hand = false;
  /** The arm is swinging back to its rest. */
  returning = false;
  /** The engine has been told the needle is down. */
  needleDown = false;

  /** The last lift was by hand, so the drop is a hand's quick drop, not the lever's slow one. */
  private byHand = false;
  private running = false;
  private runSentAt = -Infinity;
  private nudgeDirection: -1 | 0 | 1 = 0;
  private nudgeSince = 0;
  private holding = false;

  constructor(deck: DeckPort, physics: PhysicsConfig) {
    this.deck = deck;
    this.physics = physics;
    this.platter = new PlatterGesture((command) => this.deck.send(command), physics);
  }

  /** Whether a record is on the platter. */
  get hasRecord(): boolean {
    return Boolean(this.deck.current);
  }

  get switches(): DeckSwitches {
    return this.sw;
  }

  get pitch(): number {
    return pitchOf(this.sw.fader);
  }

  /** The arm is on its rest, or settling onto it. */
  get resting(): boolean {
    return !this.needleDown && !this.hand && atRest(this.armRadius);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Sends every switch to the deck: once at start, so the engine and the controls agree. */
  sync(): void {
    const { power, speed } = this.sw;
    this.deck.send({ type: "power", on: power });
    this.deck.send({ type: "speed", speed });
    this.deck.send({ type: "pitch", value: this.pitch });
  }

  setPhysics(physics: PhysicsConfig): void {
    this.physics = physics;
    this.platter.setPhysics(physics);
  }

  private change(next: Partial<DeckSwitches>): void {
    this.sw = { ...this.sw, ...next };
    this.notify();
  }

  /** Tells the controls something they show has changed: a switch, the needle landing, the arm home. */
  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  // ── the motor ────────────────────────────────────────────────────────────────────────────────────

  togglePower(): void {
    const on = !this.sw.power;
    this.change({ power: on });
    this.deck.send({ type: "power", on });
  }

  /** Start/Stop. `now` is performance.now(): until the motor's answer is heard, the last press counts. */
  toggleRun(now: number): void {
    if (!this.sw.power) return;
    this.running = !this.running;
    this.runSentAt = now;
    this.deck.send({ type: "run", on: this.running });
  }

  /** A speed button pressed or let go. 33 and 45 held together select 78. */
  pressSpeed(button: 33 | 45, down: boolean): void {
    if (!down) {
      this.speedHeld.delete(button);
      return;
    }
    this.speedHeld.add(button);
    const speed: Speed = this.speedHeld.size === 2 ? 78 : button;
    if (speed === this.sw.speed) return;
    this.change({ speed });
    this.deck.send({ type: "speed", speed });
  }

  // ── pitch ────────────────────────────────────────────────────────────────────────────────────────

  private setFaderState(fader: FaderState): void {
    const before = this.pitch;
    this.change({ fader });
    if (this.pitch !== before) this.deck.send({ type: "pitch", value: this.pitch });
  }

  /** The fader's position, −1 (away from you, slower) … +1 (towards you, faster). */
  setFader(position: number): void {
    const p = clamp(position, -1, 1);
    if (p !== this.sw.fader.position) this.setFaderState({ ...this.sw.fader, position: p });
  }

  /** Wheel notches or arrow presses, 0.02% each. */
  stepPitch(steps: number): void {
    this.setFader(steppedPosition(this.sw.fader, steps));
  }

  toggleRange(): void {
    this.setFaderState({ ...this.sw.fader, range: this.sw.fader.range === 8 ? 16 : 8 });
  }

  toggleReset(): void {
    this.setFaderState({ ...this.sw.fader, reset: !this.sw.fader.reset });
  }

  // ── hands on the platter (keys) ──────────────────────────────────────────────────────────────────

  /** A held nudge key: −1 slows, +1 pushes, 0 lets go. Its pressure grows while held. */
  nudge(direction: -1 | 0 | 1, now: number): void {
    if (direction === this.nudgeDirection) return;
    this.nudgeDirection = direction;
    this.nudgeSince = now;
    if (direction === 0) this.deck.send({ type: "nudge", pressure: 0 });
  }

  hold(on: boolean): void {
    if (on === this.holding || this.platter.active) return;
    this.holding = on;
    this.deck.send({ type: "hand", mode: on ? "hold" : "none" });
  }

  /** A hand (or a key) on the platter or the record right now: the lock detector wants hands off. */
  get handsOn(): boolean {
    return this.holding || this.nudgeDirection !== 0 || this.platter.active;
  }

  /** Lets go of everything held: the window lost focus mid-gesture. */
  releaseAll(): void {
    this.nudge(0, 0);
    this.hold(false);
    this.platter.up();
    this.releaseArm();
  }

  // ── the tonearm ──────────────────────────────────────────────────────────────────────────────────

  private liftNeedle(heard: HeardDeck): void {
    if (!this.needleDown) return;
    if (heard?.needle && heard.radius !== null) this.armRadius = heard.radius;
    this.needleDown = false;
    this.deck.send({ type: "needle", down: false });
  }

  /** The cue lever. Lowered off the record, the arm doesn't land on the platter: it goes back to its rest. */
  toggleCue(heard: HeardDeck): void {
    const up = !this.sw.cueUp;
    if (up) this.liftNeedle(heard);
    else if (!this.hand && !onRecord(this.armRadius) && !atRest(this.armRadius)) this.returning = true;
    this.change({ cueUp: up });
  }

  /** A hand takes the headshell: the needle leaves the groove at once. */
  grabArm(heard: HeardDeck): void {
    this.liftNeedle(heard);
    this.hand = true;
    this.byHand = true;
    this.returning = false;
  }

  /** The hand moves the stylus over `radius` mm from the spindle. */
  moveArm(radius: number): void {
    if (!this.hand) return;
    this.armRadius = clamp(radius, ARM.innerRadius, ARM.restRadius);
  }

  /**
   * The hand lets go. With the cue lever up the arm stays where it is; with it down the needle drops, or,
   * off the record, the arm goes back to its rest.
   */
  releaseArm(): void {
    if (!this.hand) return;
    this.hand = false;
    if (!this.sw.cueUp && !onRecord(this.armRadius) && !atRest(this.armRadius)) this.returning = true;
  }

  /** Sends the arm home: the needle lifts, the arm swings to its rest and settles. */
  returnArm(heard: HeardDeck): void {
    this.liftNeedle(heard);
    this.hand = false;
    this.returning = true;
  }

  /** The keyboard's arm: moves a hovering arm (cue lever up) by `mm`. */
  nudgeArm(mm: number): void {
    if (this.needleDown || !this.sw.cueUp) return;
    this.returning = false;
    this.armRadius = clamp(this.armRadius + mm, ARM.innerRadius, ARM.restRadius);
  }

  /** A record came or went: the engine lifted the needle; the arm goes home, as a DJ would send it. */
  recordChanged(): void {
    this.needleDown = false;
    if (!atRest(this.armRadius)) this.returning = true;
    this.notify();
  }

  toggleStylusLight(): void {
    this.change({ stylusLight: !this.sw.stylusLight });
  }

  // ── every frame ──────────────────────────────────────────────────────────────────────────────────

  /** `dt` seconds since the last frame, `now` performance.now(), `heard` the deck as heard. */
  tick(dt: number, now: number, heard: HeardDeck): void {
    if (heard && now - this.runSentAt > 400) this.running = heard.running;
    if (this.nudgeDirection !== 0)
      this.deck.send({
        type: "nudge",
        pressure: this.nudgeDirection * keyPressure((now - this.nudgeSince) / 1000, this.physics),
      });

    if (this.needleDown) {
      // in the groove the record carries the arm
      if (heard?.needle && heard.radius !== null) this.armRadius = heard.radius;
      this.lift = 0;
      return;
    }

    if (this.returning) {
      this.armRadius = Math.min(ARM.restRadius, this.armRadius + LIFT.returnSpeed * dt);
      if (this.armRadius >= ARM.restRadius) {
        this.returning = false;
        this.notify();
      }
    }

    const up = this.sw.cueUp || this.hand || this.returning;
    if (this.hand) this.byHand = true;
    else if (up) this.byHand = false;
    const tau = up ? (this.byHand ? LIFT.handRise : LIFT.cueRise) : this.byHand ? LIFT.handFall : LIFT.cueFall;
    this.lift += ((up ? 1 : 0) - this.lift) * (1 - Math.exp(-dt / tau));

    if (!up && this.lift < LIFT.touch) {
      this.lift = 0;
      const byHand = this.byHand;
      this.byHand = false;
      if (this.hasRecord && onRecord(this.armRadius)) {
        this.needleDown = true;
        // a hand's drop knocks harder than the damped cue lever
        this.deck.send({ type: "needle", down: true, radius: this.armRadius, force: byHand ? 1 : LIFT.leverForce });
        this.notify();
      }
    }
  }
}
