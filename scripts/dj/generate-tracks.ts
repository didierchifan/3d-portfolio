// Renders the four original placeholder records, encodes them, and writes their manifest entries with
// the exact beatgrid they were rendered on. Two four-on-the-floor techno, two broken-beat electro, all
// 124–132 BPM (any pair matches within ±8%), each with 16 bars of drums at both ends for mixing.
//
//   node scripts/dj/generate-tracks.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { VinylRecord } from "../../app/dj-ing/engine/types.ts";
import { RECORDS_DIR, prepareRecord } from "./prepare-record.ts";
import { type TrackSpec, renderTrack } from "./synth.ts";
import { writeWavFloat } from "./wav.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const MASTERS = path.join(ROOT, "scripts/dj/masters");
const MANIFEST = path.join(ROOT, "app/dj-ing/records/manifest.json");

type Placeholder = TrackSpec & Pick<VinylRecord, "title" | "rpm" | "labelColor">;

const TRACKS: Placeholder[] = [
  { id: "kiln", title: "Kiln", style: "techno", bpm: 126, bars: 96, seed: 11, pre: 0.2, rpm: 33, labelColor: "#e4572e" },
  { id: "concrete-bloom", title: "Concrete Bloom", style: "techno", bpm: 130, bars: 100, seed: 23, pre: 0.2, rpm: 33, labelColor: "#3a86c8" },
  { id: "wire-garden", title: "Wire Garden", style: "electro", bpm: 124, bars: 96, seed: 37, pre: 0.2, rpm: 45, labelColor: "#f2c14e" },
  { id: "low-orbit", title: "Low Orbit", style: "electro", bpm: 132, bars: 100, seed: 41, pre: 0.2, rpm: 33, labelColor: "#7b5ea7" },
];

mkdirSync(MASTERS, { recursive: true });
mkdirSync(RECORDS_DIR, { recursive: true });

let manifest: VinylRecord[] = [];
try {
  manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
} catch {}

for (const track of TRACKS) {
  const started = performance.now();
  const audio = renderTrack(track);
  const master = path.join(MASTERS, `${track.id}.wav`);
  writeWavFloat(master, audio);
  const { peaks, decoderOffset, bytes } = prepareRecord(master, track.id);
  const entry: VinylRecord = {
    id: track.id,
    title: track.title,
    artist: "Placeholder",
    audioSrc: `/dj/records/${track.id}.m4a`,
    peaksSrc: `/dj/records/${track.id}.peaks.bin`,
    bpm: track.bpm,
    firstDownbeatSec: audio.firstDownbeatSec,
    rpm: track.rpm,
    labelColor: track.labelColor,
    credit: "Original placeholder, synthesised by scripts/dj/generate-tracks.ts",
  };
  const index = manifest.findIndex((r) => r.id === track.id);
  if (index >= 0) manifest[index] = { ...manifest[index], ...entry };
  else manifest.push(entry);
  console.log(
    `${track.id}: ${track.style} ${track.bpm} BPM, ${(peaks.frames / peaks.sampleRate).toFixed(1)} s, ` +
      `${(bytes / 1e6).toFixed(1)} MB, decoder offset ${decoderOffset}, ${Math.round(performance.now() - started)} ms`,
  );
}

writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
