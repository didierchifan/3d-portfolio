/**
 * Getting a record's sound into memory without blocking anything: fetch, decode at the file's own sample
 * rate (the deck resamples as it plays), line the decoded audio up with the master, and pack it as
 * interleaved Int16 in slices that yield to the page. Five minutes of stereo is about 53 MB this way
 * instead of 106 MB of floats; the floats only live while the record is being packed.
 */

import { findOffset } from "./align.ts";
import { type PeaksData, decodePeaks } from "./peaks.ts";

export type LoadedPcm = { pcm: Int16Array; frames: number; sampleRate: number; decoderOffset: number };

const SLICE = 1 << 16;
const MAX_LAG_SECONDS = 0.15;

const yieldToPage = () =>
  new Promise<void>((resolve) => {
    const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (scheduler?.yield) scheduler.yield().then(resolve);
    else setTimeout(resolve, 0);
  });

function abortError(): Error {
  return new DOMException("The record load was cancelled", "AbortError");
}

export async function loadPeaks(url: string, signal?: AbortSignal): Promise<PeaksData> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return decodePeaks(await response.arrayBuffer());
}

export async function loadPcm(url: string, peaks: PeaksData, signal?: AbortSignal): Promise<LoadedPcm> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const encoded = await response.arrayBuffer();
  if (signal?.aborted) throw abortError();

  // An offline context at the file's rate decodes without resampling.
  const decoder = new OfflineAudioContext(2, 1, peaks.sampleRate);
  const audio = await decoder.decodeAudioData(encoded);
  if (signal?.aborted) throw abortError();

  const left = audio.getChannelData(0);
  const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left;

  // Where the master's fingerprint landed: mono, around where it should be.
  const { start, samples } = peaks.fingerprint;
  const maxLag = Math.round(MAX_LAG_SECONDS * peaks.sampleRate);
  const windowStart = Math.max(0, start - maxLag - 16);
  const windowEnd = Math.min(left.length, start + maxLag + samples.length + 16);
  const mono = new Float32Array(windowEnd - windowStart);
  for (let i = 0; i < mono.length; i++) mono[i] = (left[windowStart + i] + right[windowStart + i]) * 0.5 * 32768;
  const offset = findOffset(mono, samples, start - windowStart, maxLag);

  // Pack the master's length of frames, shifted by the decoder's offset.
  const frames = peaks.frames;
  const pcm = new Int16Array(frames * 2);
  for (let from = 0; from < frames; from += SLICE) {
    const to = Math.min(frames, from + SLICE);
    for (let i = from; i < to; i++) {
      const j = i + offset;
      if (j < 0 || j >= left.length) continue;
      const l = Math.round(left[j] * 32767);
      const r = Math.round(right[j] * 32767);
      pcm[i * 2] = l > 32767 ? 32767 : l < -32768 ? -32768 : l;
      pcm[i * 2 + 1] = r > 32767 ? 32767 : r < -32768 ? -32768 : r;
    }
    await yieldToPage();
    if (signal?.aborted) throw abortError();
  }
  return { pcm, frames, sampleRate: peaks.sampleRate, decoderOffset: offset };
}
