import type { DeckView } from "../engine/engine.ts";

/**
 * What the booth's clock hands every part once per frame: the moment being heard (audio time, output
 * latency compensated) and both decks as they are at that moment. Written by the booth before anything
 * draws; read through a ref, never React state.
 */
export type BoothFrame = {
  time: number;
  /** Seconds of heard audio since the last frame. */
  dt: number;
  views: [DeckView | null, DeckView | null];
  /** The page's clock this frame, seconds (performance.now): what records in the air move by. */
  wall: number;
};

export const emptyFrame = (): BoothFrame => ({ time: 0, dt: 0, views: [null, null], wall: 0 });

const TAU = 2 * Math.PI;

/** An unwrapped angle brought into [0, 2π), in double precision, before it becomes a float32 rotation. */
export const wrapTau = (a: number) => a - TAU * Math.floor(a / TAU);
