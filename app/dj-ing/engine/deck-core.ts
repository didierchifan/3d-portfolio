/**
 * One SL-1200MK7 with a record on it, sample by sample. The deck worklet runs it on the audio thread; the
 * Node tests run the very same code offline. It is the single source of truth for a deck: the platter's
 * and the record's speeds and angles, the needle and the groove position all live here, and everything
 * the screen shows is derived from what it reports.
 *
 * Two bodies: the platter, driven by the motor's speed servo, and the record, coupled to it by the
 * slipmat's friction (or held, or dragged, by a hand). The groove position under the needle advances at
 * the record's speed over the speed it was cut at, so a 33 record at 45 plays 35% fast, and reading the
 * groove backwards plays it backwards. Pure: no DOM, no Web Audio.
 */

import type { PhysicsConfig } from "./config.ts";
import { type GrooveMap, angleAt, dropPosition, grooveMap } from "./groove.ts";
import { readStereo } from "./hermite.ts";
import { Surface, surfaceLevels } from "./surface.ts";
import { type DeckCommand, type DeckEvent, type DeckSnapshot, type Speed, omegaOf } from "./types.ts";

const W33 = omegaOf(33);
const TAU = 2 * Math.PI;
/** The needle meets or leaves the groove over this long, so the sound never steps. Seconds. */
const CONTACT_TIME = 0.002;

type HandPoint = { time: number; angle: number };

type Constants = {
  aStart: number;
  aBrake: number;
  aCoast: number;
  servo: number;
  aSlip: number;
  inertia: number;
  aHold: number;
  follow: number;
  jitter: number;
  smooth: number;
  maxW: number;
  nudgeMax: number;
};

const approach = (value: number, target: number, step: number) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step);

export class DeckCore {
  readonly sampleRate: number;
  private readonly dt: number;
  private k!: Constants;

  // Controls, as set by the deck's buttons, fader and hands.
  power = false;
  running = false;
  speed: Speed = 33;
  pitch = 0;
  nudge = 0;
  hand: "none" | "hold" | "drag" = "none";

  // The two bodies: angular velocity (rad/s) and unwrapped angle (rad).
  wp = 0;
  thetaP = 0;
  wr = 0;
  thetaR = 0;

  // The record on the platter, if any.
  private pcm: Int16Array | null = null;
  frames = 0;
  private srcRate = 44100;
  private map: GrooveMap | null = null;
  private recordOmega = W33;

  // The needle. While it is down the record's angle is a function of t: θ = phi0 + 2π·t / turnFrames.
  needle = false;
  t = 0;
  private phi0 = 0;
  private locked = false;
  private contact = 0;

  // A dragging hand: its path in audio time, and where the record was when the drag began.
  private points: HandPoint[] = [];
  private head = 0;
  private clockOffset = Infinity;
  private anchor = 0;
  private handTarget = 0;
  private handVelocity = 0;

  private now = 0;
  private readonly frame = new Float64Array(2);
  /** The record's hiss and dust, and the needle's thump. */
  private readonly surface: Surface;
  private readonly noise = new Float64Array(2);

  constructor(sampleRate: number, physics: PhysicsConfig) {
    this.sampleRate = sampleRate;
    this.dt = 1 / sampleRate;
    this.surface = new Surface(sampleRate);
    this.configure(physics);
  }

  configure(p: PhysicsConfig): void {
    this.k = {
      aStart: W33 / p.motor.startTime,
      aBrake: W33 / p.motor.brakeTime,
      aCoast: W33 / p.motor.coastTime,
      servo: p.motor.servoTime,
      aSlip: W33 / p.slipmat.catchTime,
      inertia: p.slipmat.recordInertia,
      aHold: W33 / p.hand.holdTime,
      follow: p.hand.follow,
      jitter: p.hand.jitter,
      smooth: p.hand.smooth,
      maxW: p.hand.maxSpeed * W33,
      nudgeMax: p.nudge.max,
    };
    this.surface.setLevels(surfaceLevels(p.surface));
  }

  /** Applies a command at audio time `now`. Returns an event to send back, if any. */
  command(msg: DeckCommand, now: number): DeckEvent | null {
    switch (msg.type) {
      case "power":
        this.power = msg.on;
        if (!msg.on) this.running = false;
        return null;
      case "run":
        this.running = msg.on && this.power;
        return null;
      case "speed":
        this.speed = msg.speed;
        return null;
      case "pitch":
        this.pitch = msg.value;
        return null;
      case "nudge":
        this.nudge = Math.max(-1, Math.min(1, msg.pressure));
        return null;
      case "hand":
        if (msg.mode === "drag") this.dragTo(msg.angle, msg.at, now);
        else {
          this.hand = msg.mode;
          this.points.length = 0;
          this.head = 0;
        }
        return null;
      case "needle":
        if (msg.down) {
          const landing = !this.needle && this.map !== null;
          this.drop(msg.radius);
          if (landing) this.surface.land(msg.force ?? 1);
        } else {
          if (this.needle && this.map) this.surface.lift();
          this.needle = false;
        }
        return null;
      case "load": {
        const released = this.pcm;
        this.pcm = msg.pcm;
        this.frames = msg.frames;
        this.srcRate = msg.sampleRate;
        this.map = grooveMap(msg.frames, msg.sampleRate, msg.rpm);
        this.recordOmega = omegaOf(msg.rpm);
        this.needle = false;
        this.contact = 0;
        this.t = 0;
        this.locked = false;
        // laid down by hand: still, at the angle it was put down at, until the slipmat takes it
        this.wr = 0;
        if (msg.theta !== undefined) this.thetaR = msg.theta;
        this.surface.setRecord(msg.seed ?? 0, msg.sampleRate);
        return { type: "loaded", frames: msg.frames, released };
      }
      case "unload": {
        const released = this.pcm;
        this.pcm = null;
        this.map = null;
        this.frames = 0;
        this.needle = false;
        this.contact = 0;
        return { type: "released", pcm: released };
      }
      case "physics":
        this.configure(msg.physics);
        return null;
    }
  }

  /** The record's own speed as a playback rate: 1 = as cut, 0 = still, negative = backwards. */
  get rate(): number {
    return this.wr / this.recordOmega;
  }

  /** Renders n samples starting at audio time `time`. */
  process(left: Float32Array, right: Float32Array, n: number, time: number): void {
    const dt = this.dt;
    const contactStep = dt / CONTACT_TIME;
    const frame = this.frame;
    for (let i = 0; i < n; i++) {
      this.now = time + i * dt;
      this.stepMotor();
      this.stepRecord();
      this.thetaP += this.wp * dt;

      this.contact = this.needle ? Math.min(1, this.contact + contactStep) : Math.max(0, this.contact - contactStep);
      const map = this.map;
      if (this.contact > 0 && map && this.pcm) {
        // the groove under the needle moves at the record's speed relative to the speed it was cut at
        const rate = this.wr / this.recordOmega;
        this.t += rate * this.srcRate * dt;
        this.lockGroove(map);
        this.thetaR = angleAt(map, this.phi0, this.t);
        readStereo(this.pcm, this.frames, this.t, frame);
        let l = frame[0];
        let r = frame[1];
        if (this.surface.on) {
          // the surface is cut into the groove too: it slows, stops and reverses with the record
          this.surface.sample(this.t, map, this.noise);
          const g = Math.min(1, Math.abs(rate));
          l += this.noise[0] * g;
          r += this.noise[1] * g;
        }
        left[i] = l * this.contact;
        right[i] = r * this.contact;
      } else {
        this.thetaR += this.wr * dt;
        left[i] = 0;
        right[i] = 0;
      }
      const knock = this.surface.needle();
      if (knock !== 0) {
        left[i] += knock;
        right[i] += knock;
      }
    }
  }

  snapshot(time: number): DeckSnapshot {
    return {
      type: "snapshot",
      time,
      t: this.t,
      rate: this.rate,
      wp: this.wp,
      wr: this.wr,
      thetaP: this.thetaP,
      thetaR: this.thetaR,
      needle: this.needle && this.map !== null,
      power: this.power,
      running: this.running,
      frames: this.frames,
    };
  }

  /** The motor's speed servo, the electronic brake, or a freewheeling platter. */
  private stepMotor(): void {
    const k = this.k;
    let a: number;
    if (this.power && this.running) {
      const goal = omegaOf(this.speed) * (1 + this.pitch) * (1 + this.nudge * k.nudgeMax);
      const error = goal - this.wp;
      if (Math.abs(error) < 1e-7 * goal) {
        // settled: exactly on speed, so two decks at the same speed never drift apart by rounding.
        // The last step is a 1e-7 speed change: nothing anyone can hear or see.
        this.wp = goal;
        return;
      }
      a = Math.max(-k.aStart, Math.min(k.aStart, error / k.servo));
    } else if (this.power) {
      a = Math.max(-k.aBrake, Math.min(k.aBrake, -this.wp / k.servo));
    } else {
      // bearing friction, and a finger on the edge of a platter nobody drives
      a = -Math.sign(this.wp) * Math.min(k.aCoast, Math.abs(this.wp) / this.dt);
      a += (this.nudge * k.nudgeMax * W33) / k.servo;
    }
    this.wp += a * this.dt;
  }

  /** The slipmat between platter and record, or a hand on the record. */
  private stepRecord(): void {
    const k = this.k;
    const dt = this.dt;
    const slip = k.aSlip * dt;
    if (!this.pcm) {
      // a bare platter: nothing on the slipmat to slip
      this.wr = this.wp;
      return;
    }
    if (this.hand === "none") {
      const diff = this.wp - this.wr;
      if (Math.abs(diff) <= slip * (1 + k.inertia)) {
        // static friction: they turn as one
        const w = (this.wp + k.inertia * this.wr) / (1 + k.inertia);
        this.wp = w;
        this.wr = w;
      } else {
        // kinetic friction: the record is pulled up (or down) to the platter at a constant rate
        const s = diff > 0 ? 1 : -1;
        this.wr += s * slip;
        this.wp -= s * slip * k.inertia;
      }
      return;
    }
    if (this.hand === "hold") {
      this.wr = approach(this.wr, 0, k.aHold * dt);
    } else {
      this.handAt(this.now);
      const desired = this.handVelocity + (this.handTarget + this.anchor - this.thetaR) / k.follow;
      const clamped = Math.max(-k.maxW, Math.min(k.maxW, desired));
      this.wr += (clamped - this.wr) * Math.min(1, dt / k.smooth);
    }
    // the record slides over the slipmat, which drags the platter a little
    const diff = this.wp - this.wr;
    if (diff !== 0) this.wp -= Math.sign(diff) * Math.min(Math.abs(diff), slip) * k.inertia;
  }

  /**
   * Puts the needle on an exact groove position, turning the record's angle reference to match. No
   * turntable can do this; the tests and the lab's "cue" helper do.
   */
  placeNeedle(t: number): void {
    const map = this.map;
    if (!map) return;
    this.needle = true;
    this.contact = 1;
    this.t = t;
    this.phi0 = this.thetaR - (TAU * t) / map.turnFrames;
    this.phi0 = TAU * Math.round(this.phi0 / TAU);
    this.thetaR = angleAt(map, this.phi0, t);
    this.locked = t >= map.lockFrames;
  }

  private drop(radius: number): void {
    const map = this.map;
    this.needle = true;
    if (!map) return;
    this.t = dropPosition(map, radius, this.thetaR);
    this.phi0 = this.thetaR - (TAU * this.t) / map.turnFrames;
    this.locked = this.t >= map.lockFrames;
  }

  /** In the locked groove the needle goes round the same turn for ever, forwards or backwards. */
  private lockGroove(map: GrooveMap): void {
    if (!this.locked) {
      if (this.t >= map.lockFrames) this.locked = true;
      else return;
    }
    if (this.t >= map.lockFrames + map.turnFrames) {
      this.t -= map.turnFrames;
      this.phi0 += TAU;
    } else if (this.t < map.lockFrames) {
      this.t += map.turnFrames;
      this.phi0 -= TAU;
    }
  }

  private dragTo(angle: number, sentAt: number, now: number): void {
    const sent = sentAt / 1000;
    if (this.hand !== "drag") {
      this.hand = "drag";
      this.points.length = 0;
      this.head = 0;
      this.clockOffset = Infinity;
      this.anchor = this.thetaR - angle;
    }
    // the smallest delay seen this gesture stands for the transport; the jitter buffer absorbs the rest
    this.clockOffset = Math.min(this.clockOffset, now - sent);
    const last = this.points[this.points.length - 1];
    const time = Math.max(sent + this.clockOffset + this.k.jitter, last ? last.time + 1e-4 : -Infinity);
    this.points.push({ time, angle });
    if (this.head > 64) {
      this.points.splice(0, this.head);
      this.head = 0;
    }
  }

  /** Where the hand is at audio time τ, and how fast it turns: the path between its samples. */
  private handAt(tau: number): void {
    const points = this.points;
    while (points.length - this.head >= 2 && points[this.head + 1].time <= tau) this.head++;
    const p0 = points[this.head];
    const p1 = points[this.head + 1];
    if (!p0) {
      this.handTarget = this.thetaR - this.anchor;
      this.handVelocity = 0;
    } else if (!p1 || tau <= p0.time) {
      this.handTarget = p0.angle;
      this.handVelocity = 0;
    } else {
      const span = p1.time - p0.time;
      this.handVelocity = (p1.angle - p0.angle) / span;
      this.handTarget = p0.angle + this.handVelocity * (tau - p0.time);
    }
  }
}
