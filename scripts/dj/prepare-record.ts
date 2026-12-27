// Turns a lossless master (WAV, AIFF or FLAC) into what the booth loads: an AAC .m4a and a .peaks.bin
// with the 3-band waveform and the fingerprint the browser aligns against.
//
//   node scripts/dj/prepare-record.ts <master> <id>
//
// writes public/dj/records/<id>.m4a and <id>.peaks.bin. Uses macOS's afconvert. Then add the record to
// app/dj-ing/records/manifest.json and check its beatgrid at /lab/dj/grid.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { findOffset } from "../../app/dj-ing/engine/align.ts";
import { Biquad, highpass, lowpass } from "../../app/dj-ing/engine/filters.ts";
import { type PeaksData, encodePeaks } from "../../app/dj-ing/engine/peaks.ts";
import { type Audio, readWav } from "./wav.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
export const RECORDS_DIR = path.join(ROOT, "public/dj/records");
const COLUMNS_PER_SECOND = 150;
const FINGERPRINT = 2048;
const AAC_BITRATE = 192000;

/** 3-band peaks (low < 200 Hz < mid < 2 kHz < high) per column, √-scaled to a byte. */
export function computePeaks(audio: Audio): PeaksData {
  const { sampleRate } = audio;
  const [left, right = left] = audio.channels;
  const frames = left.length;
  const windowFrames = Math.round(sampleRate / COLUMNS_PER_SECOND);
  const columns = Math.ceil(frames / windowFrames);
  const lows = [new Biquad(lowpass(200, 0.7071, sampleRate)), new Biquad(lowpass(200, 0.7071, sampleRate))];
  const highs = [new Biquad(highpass(2000, 0.7071, sampleRate)), new Biquad(highpass(2000, 0.7071, sampleRate))];
  const bands: [Uint8Array, Uint8Array, Uint8Array] = [new Uint8Array(columns), new Uint8Array(columns), new Uint8Array(columns)];
  const peak = [0, 0, 0];
  const byte = (v: number) => Math.min(255, Math.round(Math.sqrt(Math.min(1, v)) * 255));
  for (let i = 0; i < frames; i++) {
    const x = (left[i] + right[i]) / 2;
    const low = lows[1].process(lows[0].process(x));
    const high = highs[1].process(highs[0].process(x));
    const mid = x - low - high;
    peak[0] = Math.max(peak[0], Math.abs(low));
    peak[1] = Math.max(peak[1], Math.abs(mid));
    peak[2] = Math.max(peak[2], Math.abs(high));
    if ((i + 1) % windowFrames === 0 || i === frames - 1) {
      const column = Math.floor(i / windowFrames);
      for (let b = 0; b < 3; b++) {
        bands[b][column] = byte(peak[b]);
        peak[b] = 0;
      }
    }
  }
  return { sampleRate, frames, windowFrames, columns, bands, fingerprint: fingerprintOf(audio) };
}

/** A mono stretch of the master starting just before its first loud moment. */
export function fingerprintOf(audio: Audio): PeaksData["fingerprint"] {
  const [left, right = left] = audio.channels;
  let loudest = 0;
  for (let i = 0; i < left.length; i++) loudest = Math.max(loudest, Math.abs(left[i] + right[i]) / 2);
  let first = 0;
  while (first < left.length && Math.abs(left[first] + right[first]) / 2 < loudest * 0.2) first++;
  const start = Math.max(0, first - 256);
  const samples = new Int16Array(FINGERPRINT);
  for (let k = 0; k < FINGERPRINT; k++) {
    const i = start + k;
    samples[k] = i < left.length ? Math.round(((left[i] + right[i]) / 2) * 32767) : 0;
  }
  return { start, samples };
}

/** Any audio file afconvert can read, as float WAV in a temp folder. */
function toWav(file: string, folder: string): string {
  const out = path.join(folder, `${path.basename(file)}.wav`);
  execFileSync("afconvert", ["-f", "WAVE", "-d", "LEF32", file, out]);
  return out;
}

export function prepareRecord(masterPath: string, id: string): { peaks: PeaksData; decoderOffset: number; bytes: number } {
  const temp = mkdtempSync(path.join(tmpdir(), "dj-record-"));
  try {
    const master = readWav(masterPath.toLowerCase().endsWith(".wav") ? masterPath : toWav(masterPath, temp));
    const peaks = computePeaks(master);
    const m4a = path.join(RECORDS_DIR, `${id}.m4a`);
    execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-b", String(AAC_BITRATE), "-q", "127", masterPath, m4a]);
    writeFileSync(path.join(RECORDS_DIR, `${id}.peaks.bin`), Buffer.from(encodePeaks(peaks)));

    // Decode it back the way Apple does and measure the offset the browser loader will correct.
    const decoded = readWav(toWav(m4a, temp));
    const [l, r = l] = decoded.channels;
    const mono = new Float32Array(l.length);
    for (let i = 0; i < l.length; i++) mono[i] = ((l[i] + r[i]) / 2) * 32768;
    const decoderOffset = findOffset(mono, peaks.fingerprint.samples, peaks.fingerprint.start, Math.round(0.15 * master.sampleRate));
    return { peaks, decoderOffset, bytes: statSync(m4a).size };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (import.meta.filename === path.resolve(process.argv[1] ?? "")) {
  const [master, id] = process.argv.slice(2);
  if (!master || !id) {
    console.error("usage: node scripts/dj/prepare-record.ts <master.wav|aif|flac> <id>");
    process.exit(1);
  }
  const { peaks, decoderOffset, bytes } = prepareRecord(master, id);
  console.log(
    `${id}: ${(peaks.frames / peaks.sampleRate).toFixed(2)} s at ${peaks.sampleRate} Hz, ` +
      `${(bytes / 1e6).toFixed(1)} MB AAC, Apple decoder offset ${decoderOffset} frames`,
  );
}
