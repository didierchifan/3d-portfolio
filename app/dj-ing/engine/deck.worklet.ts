/**
 * The deck's AudioWorkletProcessor: a thin shell around DeckCore. Bundled on its own by
 * scripts/dj/build-worklets.mjs into public/dj/worklets/deck.js. Commands arrive on the port; every
 * second render quantum (≈ 6 ms) it posts a snapshot stamped with the audio time it describes. Released
 * records go back to the main thread with their buffers transferred, so no large free happens here.
 */

import { normalizePhysics } from "./config.ts";
import { DeckCore } from "./deck-core.ts";
import type { DeckCommand, DeckEvent } from "./types.ts";
import { RETIRE, RETIRED, type RetireMessage, scope } from "./worklet-scope.ts";

const SNAPSHOT_EVERY = 2;

class DeckProcessor extends scope.AudioWorkletProcessor {
  private core: DeckCore;
  private blocks = 0;
  private retiring = false;

  constructor(options: { processorOptions?: { physics?: unknown } }) {
    super();
    this.core = new DeckCore(scope.sampleRate, normalizePhysics(options.processorOptions?.physics));
    this.port.onmessage = (event: MessageEvent<DeckCommand | RetireMessage>) => {
      if (this.retiring) return;
      if (event.data.type === RETIRE) {
        this.retiring = true;
        return;
      }
      this.send(this.core.command(event.data, scope.currentTime));
    };
  }

  private send(event: DeckEvent | null) {
    if (!event) return;
    const pcm = event.type === "loaded" ? event.released : event.type === "released" ? event.pcm : null;
    this.port.postMessage(event, pcm ? [pcm.buffer] : []);
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    if (this.retiring) {
      // the record was unloaded and handed back before this: nothing left to hold
      this.port.postMessage({ type: RETIRED });
      return false;
    }
    const out = outputs[0];
    const left = out[0];
    const right = out[1] ?? out[0];
    this.core.process(left, right, left.length, scope.currentTime);
    if (++this.blocks % SNAPSHOT_EVERY === 0)
      this.port.postMessage(this.core.snapshot(scope.currentTime + left.length / scope.sampleRate));
    return true;
  }
}

scope.registerProcessor("dj-deck", DeckProcessor);
