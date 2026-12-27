/**
 * The mixer on the main thread. It holds the panel's state: every knob, button and switch, the one source of
 * truth for whatever draws them (HTML now, the 3D panel later). Changes go to the mixer worklet as they
 * happen; the meters come back and are read at the moment the listener is hearing. No React.
 */

import { retire } from "./retire.ts";
import { LIMITER_WINDOW } from "./limiter.ts";
import type { MixerConfig } from "./mixer-config.ts";
import type { ControlId, Headphones, MixerControls } from "./mixer-controls.ts";
import type { MixerCommand, MixerMeters } from "./mixer-core.ts";

export const MIXER_WORKLET = "/dj/worklets/mixer.js";

const CAPACITY = 48; // ≈ 500 ms of meter reports

type Listener = (id: ControlId | "headphones") => void;

export class MixerHandle {
  readonly node: AudioWorkletNode;
  readonly controls: MixerControls;
  headphones: Headphones;
  /** The delay the mixer adds before the speakers (the limiter's look-ahead), seconds. */
  readonly latency: number;
  private ring: MixerMeters[] = [];
  private next = 0;
  private listeners = new Set<Listener>();

  constructor(context: BaseAudioContext, config: MixerConfig, controls: MixerControls, headphones: Headphones) {
    this.controls = { ...controls };
    this.headphones = headphones;
    this.latency = (LIMITER_WINDOW - 1) / context.sampleRate;
    this.node = new AudioWorkletNode(context, "dj-mixer", {
      numberOfInputs: 4,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: "explicit",
      channelInterpretation: "speakers",
      processorOptions: { config, controls: this.controls, headphones },
    });
    this.node.port.onmessage = (event: MessageEvent<MixerMeters>) => {
      if (event.data.type === "meters") this.push(event.data);
    };
  }

  private send(command: MixerCommand) {
    this.node.port.postMessage(command);
  }

  set<K extends ControlId>(id: K, value: MixerControls[K]): void {
    if (this.controls[id] === value) return;
    this.controls[id] = value;
    this.send({ type: "set", id, value });
    for (const listener of this.listeners) listener(id);
  }

  setHeadphones(state: Headphones): void {
    if (state === this.headphones) return;
    this.headphones = state;
    this.send({ type: "headphones", state });
    for (const listener of this.listeners) listener("headphones");
  }

  setConfig(config: MixerConfig): void {
    this.send({ type: "config", config });
  }

  /** Called with the id of every change, knobs included: filter for what you draw. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private push(meters: MixerMeters) {
    if (this.ring.length < CAPACITY) this.ring.push(meters);
    else this.ring[this.next] = meters;
    this.next = (this.next + 1) % CAPACITY;
  }

  /** The meters at audio time `time` (normally Engine.heardTime()): the newest report not after it. */
  metersAt(time: number): Float32Array | null {
    const n = this.ring.length;
    if (!n) return null;
    const oldest = n < CAPACITY ? 0 : this.next;
    let found = this.ring[oldest];
    for (let i = 0; i < n; i++) {
      const report = this.ring[(oldest + i) % n];
      if (report.time > time) break;
      found = report;
    }
    return found.levels;
  }

  /** Stops the processor for good (while the context still renders). */
  retire(): Promise<boolean> {
    return retire(this.node);
  }

  dispose(): void {
    this.node.disconnect();
    this.node.port.onmessage = null;
    this.node.port.close();
    this.listeners.clear();
  }
}
