// WAV in and out for the record scripts. Reads PCM 16/24/32-bit and 32-bit float (plain or
// WAVE_FORMAT_EXTENSIBLE); writes 32-bit float, the lossless master the encoder starts from.
import { readFileSync, writeFileSync } from "node:fs";

export type Audio = { sampleRate: number; channels: Float32Array[] };

export function readWav(path: string): Audio {
  const file = readFileSync(path);
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const tag = (at: number) => file.toString("ascii", at, at + 4);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error(`${path}: not a WAV file`);
  let format = 0;
  let channels = 0;
  let sampleRate = 0;
  let bits = 0;
  let data: { at: number; size: number } | null = null;
  for (let at = 12; at + 8 <= file.length; ) {
    const id = tag(at);
    const size = view.getUint32(at + 4, true);
    if (id === "fmt ") {
      format = view.getUint16(at + 8, true);
      channels = view.getUint16(at + 10, true);
      sampleRate = view.getUint32(at + 12, true);
      bits = view.getUint16(at + 22, true);
      if (format === 0xfffe) format = view.getUint16(at + 32, true); // the sub-format GUID's first two bytes
    } else if (id === "data") data = { at: at + 8, size: Math.min(size, file.length - at - 8) };
    at += 8 + size + (size & 1);
  }
  if (!data || !channels) throw new Error(`${path}: no audio`);
  const bytes = bits / 8;
  const frames = Math.floor(data.size / (bytes * channels));
  const out = Array.from({ length: channels }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++)
    for (let c = 0; c < channels; c++) {
      const at = data.at + (i * channels + c) * bytes;
      let v: number;
      if (format === 3 && bits === 32) v = view.getFloat32(at, true);
      else if (bits === 16) v = view.getInt16(at, true) / 32768;
      else if (bits === 24) v = ((view.getUint8(at) | (view.getUint8(at + 1) << 8) | (view.getInt8(at + 2) << 16)) / 8388608);
      else if (bits === 32) v = view.getInt32(at, true) / 2147483648;
      else throw new Error(`${path}: ${bits}-bit format ${format} not supported`);
      out[c][i] = v;
    }
  return { sampleRate, channels: out };
}

export function writeWavFloat(path: string, audio: Audio): void {
  const channels = audio.channels.length;
  const frames = audio.channels[0].length;
  const dataSize = frames * channels * 4;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(3, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(audio.sampleRate, 24);
  buffer.writeUInt32LE(audio.sampleRate * channels * 4, 28);
  buffer.writeUInt16LE(channels * 4, 32);
  buffer.writeUInt16LE(32, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);
  let at = 44;
  for (let i = 0; i < frames; i++)
    for (let c = 0; c < channels; c++) {
      buffer.writeFloatLE(audio.channels[c][i], at);
      at += 4;
    }
  writeFileSync(path, buffer);
}
