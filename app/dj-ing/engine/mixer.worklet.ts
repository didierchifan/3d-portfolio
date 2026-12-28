/**
 * The mixer's AudioWorkletProcessor: a thin shell around MixerCore. Four inputs, one per channel (deck A
 * is wired into input 2, deck B into input 3), one stereo output to the speakers. Control changes arrive on
 * the port; every fourth render quantum (≈ 11 ms) it posts the meters, stamped with the audio time they
 * describe. Bundled on its own into public/dj/worklets/mixer.js.
 */

import { normalizeMixer } from "./mixer-config.ts";
import { type Headphones, type MixerControls, defaultControls } from "./mixer-controls.ts";
import { type MixerCommand, MixerCore, type MixerMeters } from "./mixer-core.ts";
import { RETIRE, RETIRED, type RetireMessage, scope } from "./worklet-scope.ts";

const METERS_EVERY = 4;

type Options = { processorOptions?: { config?: unknown; controls?: Partial<MixerControls>; headphones?: Headphones } };

class MixerProcessor extends scope.AudioWorkletProcessor {
  private core: MixerCore;
  private blocks = 0;
  private retiring = false;

  constructor(options: Options) {
    super();
    const { config, controls, headphones } = options.processorOptions ?? {};
    this.core = new MixerCore(scope.sampleRate, normalizeMixer(config), { ...defaultControls(), ...controls }, headphones ?? "off");
    this.port.onmessage = (event: MessageEvent<MixerCommand | RetireMessage>) => {
      if (this.retiring) return;
      if (event.data.type === RETIRE) this.retiring = true;
      else this.core.command(event.data);
    };
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    if (this.retiring) {
      this.port.postMessage({ type: RETIRED });
      return false;
    }
    const out = outputs[0];
    const left = out[0];
    const right = out[1] ?? out[0];
    this.core.process(inputs, left, right, left.length);
    if (++this.blocks % METERS_EVERY === 0) {
      const levels = this.core.meters();
      const message: MixerMeters = { type: "meters", time: scope.currentTime + left.length / scope.sampleRate, levels };
      this.port.postMessage(message, [levels.buffer]);
    }
    return true;
  }
}

scope.registerProcessor("dj-mixer", MixerProcessor);
