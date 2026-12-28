/**
 * The .peaks.bin file that travels with each record: the facts the groove needs before the audio has
 * decoded (sample rate, length), 3-band waveform peaks for the display, and a fingerprint of the master
 * that lets the loader undo whatever delay the browser's AAC decoder adds. Written by
 * scripts/dj/prepare-record.ts, read in the browser. Little-endian:
 *
 *   0  "DJPK"            4  u16 version        6  u16 bands (3: low, mid, high)
 *   8  u32 sampleRate   12  u32 frames         16 u32 windowFrames (frames per column)
 *   20 u32 columns      24 u32 fpStart        28 u32 fpLength
 *   32 i16 fingerprint[fpLength], mono, from frame fpStart of the master
 *   …  u8 low[columns], u8 mid[columns], u8 high[columns]: √(peak) × 255
 */

export type PeaksData = {
  sampleRate: number;
  frames: number;
  windowFrames: number;
  columns: number;
  bands: [low: Uint8Array, mid: Uint8Array, high: Uint8Array];
  fingerprint: { start: number; samples: Int16Array };
};

const MAGIC = 0x4b504a44; // "DJPK"
const VERSION = 1;
const HEADER = 32;

export function encodePeaks(data: PeaksData): ArrayBuffer {
  const fp = data.fingerprint.samples;
  const size = HEADER + fp.length * 2 + data.columns * 3;
  const buffer = new ArrayBuffer(size);
  const view = new DataView(buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint16(4, VERSION, true);
  view.setUint16(6, 3, true);
  view.setUint32(8, data.sampleRate, true);
  view.setUint32(12, data.frames, true);
  view.setUint32(16, data.windowFrames, true);
  view.setUint32(20, data.columns, true);
  view.setUint32(24, data.fingerprint.start, true);
  view.setUint32(28, fp.length, true);
  for (let i = 0; i < fp.length; i++) view.setInt16(HEADER + i * 2, fp[i], true);
  const bands = new Uint8Array(buffer, HEADER + fp.length * 2);
  data.bands.forEach((band, b) => bands.set(band.subarray(0, data.columns), b * data.columns));
  return buffer;
}

export function decodePeaks(buffer: ArrayBuffer): PeaksData {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== MAGIC) throw new Error("Not a .peaks.bin file");
  if (view.getUint16(4, true) !== VERSION) throw new Error("Unknown .peaks.bin version");
  const columns = view.getUint32(20, true);
  const fpLength = view.getUint32(28, true);
  const samples = new Int16Array(fpLength);
  for (let i = 0; i < fpLength; i++) samples[i] = view.getInt16(HEADER + i * 2, true);
  const start = HEADER + fpLength * 2;
  const band = (b: number) => new Uint8Array(buffer.slice(start + b * columns, start + (b + 1) * columns));
  return {
    sampleRate: view.getUint32(8, true),
    frames: view.getUint32(12, true),
    windowFrames: view.getUint32(16, true),
    columns,
    bands: [band(0), band(1), band(2)],
    fingerprint: { start: view.getUint32(24, true), samples },
  };
}
