/** The AudioWorkletGlobalScope, typed just enough for the booth's processors (DOM typings don't cover it). */

type ProcessorBase = { readonly port: MessagePort };

type WorkletScope = {
  sampleRate: number;
  currentTime: number;
  AudioWorkletProcessor: new () => ProcessorBase;
  registerProcessor(name: string, processor: unknown): void;
};

export const scope = globalThis as unknown as WorkletScope;

/**
 * Retiring a processor: the main thread posts RETIRE; the processor answers RETIRED from its next
 * process() and returns false from then on. A processor that keeps returning true keeps its node alive
 * (the browser counts it as pending activity), and the node keeps its AudioContext, closed or not: every
 * visit to the booth would leave one behind, with whatever the worklet still holds.
 */
export const RETIRE = "retire";
export const RETIRED = "retired";
export type RetireMessage = { type: typeof RETIRE };
