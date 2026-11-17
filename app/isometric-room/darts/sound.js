// The game's sounds, synthesised with Web Audio so they cost no downloads. Each one
// plays in answer to a throw, so the browser has had a gesture and lets it sound.

let context = null;
let noise = null;

function audio() {
  if (typeof window === "undefined") return null;
  if (!context) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    context = new AudioContext();
  }
  if (context.state === "suspended") context.resume();
  return context;
}

function noiseBuffer(ctx) {
  if (noise) return noise;
  const length = ctx.sampleRate * 0.5;
  noise = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

// filtered noise with a fast attack and an exponential tail
function hiss(ctx, { at, duration, type, from, to = from, q = 1, gain }) {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + duration);
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.004, duration / 4));
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  source.connect(filter).connect(envelope).connect(ctx.destination);
  source.start(at, Math.random() * 0.4);
  source.stop(at + duration + 0.02);
}

function tone(ctx, { at, duration, from, to = from, gain, type = "sine" }) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + duration);
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(gain, at + 0.003);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(envelope).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

// the dart leaving the hand
export function playThrow() {
  const ctx = audio();
  if (!ctx) return;
  const at = ctx.currentTime;
  hiss(ctx, { at, duration: 0.22, type: "bandpass", from: 450, to: 1700, q: 1.4, gain: 0.05 });
}

// the point going into the sisal; the wires add a small tick
export function playHit(ring) {
  const ctx = audio();
  if (!ctx) return;
  const at = ctx.currentTime;
  hiss(ctx, { at, duration: 0.05, type: "lowpass", from: 2400, to: 700, gain: 0.32 });
  tone(ctx, { at, duration: 0.09, from: 170, to: 70, gain: 0.28 });
  if (ring === "treble" || ring === "double" || ring === "bull" || ring === "bullseye")
    hiss(ctx, { at, duration: 0.03, type: "bandpass", from: 4200, q: 6, gain: 0.07 });
}

// off the plaster, then the floor
export function playWall() {
  const ctx = audio();
  if (!ctx) return;
  const at = ctx.currentTime;
  hiss(ctx, { at, duration: 0.06, type: "bandpass", from: 1300, to: 900, q: 2, gain: 0.22 });
  tone(ctx, { at, duration: 0.05, from: 520, to: 340, gain: 0.08, type: "triangle" });
  hiss(ctx, { at: at + 0.42, duration: 0.05, type: "bandpass", from: 2600, q: 3, gain: 0.05 });
  hiss(ctx, { at: at + 0.5, duration: 0.04, type: "bandpass", from: 3100, q: 3, gain: 0.03 });
}
