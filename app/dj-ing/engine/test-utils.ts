// Helpers shared by the engine's tests (not a test file itself).
import { readFileSync } from "node:fs";
import path from "node:path";
import { type PhysicsConfig, normalizePhysics } from "./config.ts";
import { DeckCore } from "./deck-core.ts";

export const SR = 48000;
export const SOURCE_RATE = 44100;

export function physics(overrides: Partial<{ [G in keyof PhysicsConfig]: Partial<PhysicsConfig[G]> }> = {}): PhysicsConfig {
  const base = JSON.parse(readFileSync(path.join(import.meta.dirname, "physics.json"), "utf8"));
  for (const [group, values] of Object.entries(overrides)) Object.assign(base[group], values);
  return normalizePhysics(base);
}

/** A track of single-sample clicks on every beat: easy to find again, to a fraction of a sample. */
export function clickTrack(bpm: number, firstBeat: number, seconds: number): { pcm: Int16Array; frames: number } {
  const frames = Math.round(seconds * SOURCE_RATE);
  const pcm = new Int16Array(frames * 2);
  for (let k = 0; ; k++) {
    const frame = Math.round((firstBeat + (k * 60) / bpm) * SOURCE_RATE);
    if (frame >= frames) break;
    pcm[frame * 2] = 30000;
    pcm[frame * 2 + 1] = 30000;
  }
  return { pcm, frames };
}

/** A deck spinning at speed with a record on it, needle up. */
export function spinningDeck(track: { pcm: Int16Array; frames: number }, options: { pitch?: number; rpm?: 33 | 45 } = {}) {
  const deck = new DeckCore(SR, physics());
  deck.command({ type: "load", pcm: track.pcm, frames: track.frames, sampleRate: SOURCE_RATE, rpm: options.rpm ?? 33 }, 0);
  deck.command({ type: "power", on: true }, 0);
  deck.command({ type: "pitch", value: options.pitch ?? 0 }, 0);
  deck.command({ type: "run", on: true }, 0);
  const time = { now: 0 };
  render(deck, 2, time); // up to speed and settled
  return { deck, time };
}

const BLOCK = 128;
const scratchL = new Float32Array(BLOCK);
const scratchR = new Float32Array(BLOCK);

/**
 * Renders `seconds` of a deck in 128-frame blocks, like the worklet. `onBlock` sees each block's left
 * channel and the audio time of its first frame.
 */
export function render(
  deck: DeckCore,
  seconds: number,
  time: { now: number },
  onBlock?: (left: Float32Array, start: number) => void,
): void {
  const blocks = Math.round((seconds * SR) / BLOCK);
  for (let b = 0; b < blocks; b++) {
    deck.process(scratchL, scratchR, BLOCK, time.now);
    onBlock?.(scratchL, time.now);
    time.now += BLOCK / SR;
  }
}

/** Finds clicks in rendered audio: local peaks over a threshold, timed by a parabola through the peak. */
export class ClickFinder {
  times: number[] = [];
  private prev2 = 0;
  private prev1 = 0;
  private index = 0;

  feed(block: Float32Array, start: number): void {
    for (let i = 0; i < block.length; i++) {
      const x = block[i];
      const a = this.prev2;
      const b = this.prev1;
      if (b > 0.3 && b >= a && b > x) {
        const shift = (0.5 * (a - x)) / (a - 2 * b + x || 1);
        // b was the previous sample
        this.times.push(start + (i - 1 + shift) / SR);
      }
      this.prev2 = this.prev1;
      this.prev1 = x;
      this.index++;
    }
  }
}
