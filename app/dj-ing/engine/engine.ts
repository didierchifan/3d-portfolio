/**
 * The booth's audio engine on the main thread: one AudioContext, one deck worklet per turntable wired into
 * the mixer worklet (deck A → channel 2, deck B → channel 3), and the screen's view of each. The worklets
 * own every position and level; this side only sends commands and reads their reports back at the moment
 * the listener is hearing, compensated for output latency.
 *
 * No React. Start it from a user gesture: Engine.start() creates the AudioContext before its first await.
 */

import { SnapshotTrack } from "./clock.ts";
import type { PhysicsConfig } from "./config.ts";
import { type GrooveMap, grooveMap, radiusAt } from "./groove.ts";
import type { MixerConfig } from "./mixer-config.ts";
import { DECK_CHANNEL, type Headphones, type MixerControls, defaultControls } from "./mixer-controls.ts";
import { MIXER_WORKLET, MixerHandle } from "./mixer-handle.ts";
import type { PeaksData } from "./peaks.ts";
import { loadPcm, loadPeaks } from "./records.ts";
import { retire } from "./retire.ts";
import { seedOf } from "./surface.ts";
import type { DeckCommand, DeckEvent, VinylRecord } from "./types.ts";

export const DECK_WORKLET = "/dj/worklets/deck.js";
/** How long close() takes to bring a playing booth down to silence, seconds. */
const CLOSE_FADE = 0.04;

export type EngineOptions = {
  physics: PhysicsConfig;
  mixer: MixerConfig;
  /** The panel as it starts: defaultControls() when left out. */
  controls?: MixerControls;
  headphones?: Headphones;
};

/** A deck as the screen should draw it right now. */
export type DeckView = {
  /** Audio time this view describes: the moment being heard. */
  time: number;
  /** Groove position in source frames, and in seconds of the track. */
  t: number;
  sec: number;
  rate: number;
  wp: number;
  wr: number;
  thetaP: number;
  thetaR: number;
  needle: boolean;
  /** Where the needle sits (mm from the spindle) while it is down. */
  radius: number | null;
  power: boolean;
  running: boolean;
  /** A record is on the platter at this moment (the platter is bare between two records). */
  loaded: boolean;
};

export type DeckRecord = { record: VinylRecord; peaks: PeaksData; map: GrooveMap; decoderOffset: number };

/** A record whose sound is decoded and packed, ready to lay on a platter. Its buffer goes to the worklet. */
export type PreparedRecord = {
  record: VinylRecord;
  peaks: PeaksData;
  pcm: Int16Array;
  frames: number;
  sampleRate: number;
  decoderOffset: number;
};

type Listener = () => void;

export class DeckHandle {
  readonly node: AudioWorkletNode;
  /** The record on the platter, once its sound is in the worklet. */
  current: DeckRecord | null = null;
  /** The record being fetched and decoded, if any. */
  loading: VinylRecord | null = null;
  private track = new SnapshotTrack();
  private listeners = new Set<Listener>();
  private abort: AbortController | null = null;
  /** Every fetch and decode under way, so closing the booth can cancel them. */
  private preparing = new Set<AbortController>();

  constructor(context: AudioContext, physics: PhysicsConfig) {
    this.node = new AudioWorkletNode(context, "dj-deck", {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { physics },
    });
    this.node.port.onmessage = (event: MessageEvent<DeckEvent>) => this.receive(event.data);
  }

  send(command: DeckCommand, transfer: Transferable[] = []): void {
    this.node.port.postMessage(command, transfer);
  }

  /** Discrete changes (a record arrived or left). Never called per frame. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit() {
    for (const listener of this.listeners) listener();
  }

  private receive(event: DeckEvent) {
    if (event.type === "snapshot") this.track.push(event);
    // "loaded" and "released" hand back the replaced record's buffer: dropping it here frees it.
  }

  /**
   * Fetches and decodes a record into the deck's Int16 format, on the main thread's idle time and the
   * browser's decoder: the audio thread never waits for it, so the other deck never notices.
   */
  async prepare(record: VinylRecord, signal?: AbortSignal): Promise<PreparedRecord> {
    const abort = new AbortController();
    const forward = () => abort.abort();
    signal?.addEventListener("abort", forward);
    this.preparing.add(abort);
    try {
      const peaks = await loadPeaks(record.peaksSrc, abort.signal);
      const loaded = await loadPcm(record.audioSrc, peaks, abort.signal);
      if (abort.signal.aborted) throw new DOMException("The record load was cancelled", "AbortError");
      return { record, peaks, ...loaded };
    } finally {
      signal?.removeEventListener("abort", forward);
      this.preparing.delete(abort);
    }
  }

  /**
   * Lays a prepared record on the platter, still, at angle `theta` if given. Its buffer moves to the
   * worklet; the record it replaces comes back and is dropped, so only records on a platter stay in memory.
   */
  put(prepared: PreparedRecord, theta?: number): void {
    const { record, peaks, pcm, frames, sampleRate, decoderOffset } = prepared;
    this.send({ type: "load", pcm, frames, sampleRate, rpm: record.rpm, theta, seed: seedOf(record.id) }, [pcm.buffer]);
    this.current = { record, peaks, map: grooveMap(frames, sampleRate, record.rpm), decoderOffset };
    this.emit();
  }

  /**
   * Fetches, decodes and puts a record on the platter at once (the bench, and the booth's first records).
   * The needle lifts first, as it would. A newer load cancels this one.
   */
  async load(record: VinylRecord): Promise<void> {
    this.abort?.abort();
    const abort = new AbortController();
    this.abort = abort;
    this.loading = record;
    this.emit();
    try {
      const prepared = await this.prepare(record, abort.signal);
      if (abort.signal.aborted) return;
      this.send({ type: "needle", down: false });
      this.put(prepared);
    } catch (error) {
      if ((error as Error).name !== "AbortError") throw error;
    } finally {
      if (this.abort === abort) {
        this.abort = null;
        this.loading = null;
        this.emit();
      }
    }
  }

  /** Takes the record off: the platter is bare, and the record's sound is freed. */
  unload(): void {
    this.abort?.abort();
    this.send({ type: "unload" });
    this.current = null;
    this.emit();
  }

  /** The deck at audio time `time` (normally Engine.heardTime()). */
  view(time: number): DeckView | null {
    const map = this.current?.map ?? null;
    const sampleRate = this.current?.peaks.sampleRate ?? 44100;
    const state = this.track.at(time, sampleRate, map ? map.turnFrames / 2 : Infinity);
    if (!state) return null;
    return {
      time,
      t: state.t,
      sec: state.t / sampleRate,
      rate: state.rate,
      wp: state.wp,
      wr: state.wr,
      thetaP: state.thetaP,
      thetaR: state.thetaR,
      needle: state.needle,
      radius: state.needle && map ? radiusAt(map, state.t) : null,
      power: state.power,
      running: state.running,
      loaded: state.frames > 0,
    };
  }

  /** Unloads the record and stops the processor for good (while the context still renders). */
  retire(): Promise<boolean> {
    this.abort?.abort();
    for (const abort of this.preparing) abort.abort();
    this.send({ type: "unload" });
    return retire(this.node);
  }

  dispose(): void {
    this.abort?.abort();
    for (const abort of this.preparing) abort.abort();
    this.send({ type: "unload" });
    this.node.disconnect();
    this.node.port.onmessage = null;
    this.node.port.close();
    this.listeners.clear();
  }
}

export class Engine {
  readonly context: AudioContext;
  readonly decks: [DeckHandle, DeckHandle];
  /** The WARM4: everything audible goes through it to the speakers. */
  readonly mixer: MixerHandle;
  /**
   * After the mixer's limiter, before the speakers: at 1 it is a wire. Only leaving the booth turns it
   * down, so the music fades instead of being cut off mid-wave (a click).
   */
  readonly output: GainNode;
  /** Extra delay between the decks and the speakers that the context doesn't know about (seconds). */
  extraLatency = 0;

  private constructor(context: AudioContext, options: EngineOptions) {
    this.context = context;
    this.mixer = new MixerHandle(context, options.mixer, options.controls ?? defaultControls(), options.headphones ?? "off");
    this.decks = [new DeckHandle(context, options.physics), new DeckHandle(context, options.physics)];
    this.decks.forEach((deck, i) => deck.node.connect(this.mixer.node, 0, DECK_CHANNEL[i] - 1));
    this.output = new GainNode(context, { gain: 1 });
    this.mixer.node.connect(this.output).connect(context.destination);
  }

  /** Ramps the speakers to `level` (0–1) over `seconds`, from wherever they are. */
  fade(level: number, seconds: number): void {
    const gain = this.output.gain;
    const now = this.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(level, now + Math.max(0.001, seconds));
  }

  /** Call from a click or key handler: the context is created and resumed before the first await. */
  static async start(options: EngineOptions, urls = { deck: DECK_WORKLET, mixer: MIXER_WORKLET }): Promise<Engine> {
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback"; // iOS: play even with the silent switch on
    const context = new AudioContext({ latencyHint: "interactive" });
    const resumed = context.resume();
    await Promise.all([context.audioWorklet.addModule(urls.deck), context.audioWorklet.addModule(urls.mixer)]);
    await resumed;
    return new Engine(context, options);
  }

  /** The audio time whose samples are leaving the speakers now. */
  heardTime(): number {
    const ctx = this.context;
    const stamp = ctx.getOutputTimestamp?.();
    let time: number;
    if (stamp && stamp.contextTime && stamp.performanceTime)
      time = stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000;
    else time = ctx.currentTime - (ctx.outputLatency || 0) - (ctx.baseLatency || 0);
    return Math.min(time, ctx.currentTime) - this.mixer.latency - this.extraLatency;
  }

  /** The latencies the browser reports, for the lab's readout. */
  latencies(): { base: number; output: number; timestamp: boolean } {
    const ctx = this.context;
    return {
      base: ctx.baseLatency || 0,
      output: ctx.outputLatency || 0,
      timestamp: typeof ctx.getOutputTimestamp === "function",
    };
  }

  setPhysics(physics: PhysicsConfig): void {
    for (const deck of this.decks) deck.send({ type: "physics", physics });
  }

  /**
   * Suspends with the tab, resumes on return, and recovers from iOS interruptions (a call, Siri) at the
   * next touch or key. Returns the cleanup.
   */
  installLifecycle(): () => void {
    const ctx = this.context;
    let hidden = document.visibilityState === "hidden";
    const onVisibility = () => {
      hidden = document.visibilityState === "hidden";
      if (hidden) ctx.suspend();
      else ctx.resume();
    };
    const onGesture = () => {
      if (!hidden && ctx.state !== "running" && ctx.state !== "closed") ctx.resume();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
    };
  }

  /** Stops everything and frees it: worklets, records, the context. A playing booth fades out first, in a blink. */
  async close(): Promise<void> {
    if (this.closing) return this.closing;
    this.closing = (async () => {
      const ctx = this.context;
      if (ctx.state === "running") {
        this.fade(0, CLOSE_FADE);
        await new Promise((resolve) => setTimeout(resolve, CLOSE_FADE * 1000 + 20));
      } else if (ctx.state !== "closed") {
        // a suspended context renders nothing, so its processors can't retire: wake it, silent
        this.output.gain.value = 0;
        await Promise.race([ctx.resume().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 200))]);
      }
      // the processors stop for good while the context still renders, so the browser can let it all go
      if (ctx.state === "running") await Promise.all([...this.decks.map((deck) => deck.retire()), this.mixer.retire()]);
      for (const deck of this.decks) deck.dispose();
      this.mixer.dispose();
      this.output.disconnect();
      if (this.context.state !== "closed") await this.context.close();
    })();
    return this.closing;
  }

  private closing: Promise<void> | null = null;
}
