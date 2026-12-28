/**
 * Hands on a turntable, as commands to its deck. Shared by the lab's 2D platter and the 3D decks: where a
 * pointer lands decides what it does.
 *
 * - On the record: holding stops it, dragging turns it (cueing, scratching), letting go hands it back to
 *   the slipmat.
 * - On the platter edge, past the record: dragging against the rotation is a finger braking the edge;
 *   with it, a push. The further the drag, the harder the press: progressive, up to physics.nudge.max.
 * - On the label: pushing it forwards speeds the record up the same way.
 *
 * Angles are radians, clockwise from above positive (the way the platter turns).
 */

import type { PhysicsConfig } from "../engine/config.ts";
import { DISC } from "../engine/groove.ts";
import type { DeckCommand } from "../engine/types.ts";

/** SL-1200 platter radius, mm (332 mm across with its dotted rim). */
export const PLATTER_RADIUS = 166;

export type Zone = "label" | "record" | "edge";

/** What a press at `radius` mm from the spindle touches. */
export function zoneAt(radius: number, hasRecord: boolean): Zone | null {
  if (radius > PLATTER_RADIUS + 8) return null;
  if (!hasRecord) return radius > 20 ? "edge" : null;
  if (radius <= DISC.label) return "label";
  if (radius <= DISC.edge) return "record";
  return "edge";
}

/** Unwraps a jump in atan2 angle into the short way round. */
const delta = (from: number, to: number) => {
  let d = to - from;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
};

export class PlatterGesture {
  private zone: Zone | null = null;
  private last = 0;
  private turned = 0;
  private moved = false;
  private send: (command: DeckCommand) => void;
  private physics: PhysicsConfig;

  constructor(send: (command: DeckCommand) => void, physics: PhysicsConfig) {
    this.send = send;
    this.physics = physics;
  }

  setPhysics(physics: PhysicsConfig): void {
    this.physics = physics;
  }

  get active(): boolean {
    return this.zone !== null;
  }

  get touching(): Zone | null {
    return this.zone;
  }

  down(zone: Zone, angle: number): void {
    this.zone = zone;
    this.last = angle;
    this.turned = 0;
    this.moved = false;
    if (zone === "record") this.send({ type: "hand", mode: "hold" });
  }

  /** `now` is performance.now(): the deck spaces the hand's path by it. */
  move(angle: number, now: number): void {
    if (!this.zone) return;
    this.turned += delta(this.last, angle);
    this.last = angle;
    if (this.zone === "record") {
      if (!this.moved && Math.abs(this.turned) < 0.002) return;
      this.moved = true;
      this.send({ type: "hand", mode: "drag", angle: this.turned, at: now });
      return;
    }
    const travel = this.physics.nudge.edgeTravel;
    const raw = this.turned / travel;
    const pressure = this.zone === "label" ? Math.min(1, Math.max(0, raw)) : Math.min(1, Math.max(-1, raw));
    this.send({ type: "nudge", pressure });
  }

  up(): void {
    if (this.zone === "record") this.send({ type: "hand", mode: "none" });
    else if (this.zone) this.send({ type: "nudge", pressure: 0 });
    this.zone = null;
  }
}

/** A held nudge key's pressure after `seconds`: starts light, grows to full. */
export function keyPressure(seconds: number, physics: PhysicsConfig): number {
  const { keyStart, keyRamp } = physics.nudge;
  return Math.min(1, keyStart + (1 - keyStart) * (seconds / keyRamp));
}
