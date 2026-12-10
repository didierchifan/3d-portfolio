/**
 * The sound of the game, synthesized: no files. A paddle is a low, short "tock"; the table a brighter
 * "pok". Each is a sine dropping in pitch for the body and a burst of band-passed noise for the click.
 * Off until the visitor turns it on, which is also the gesture the browser needs to start audio.
 */

let ctx = null;
let master = null;
let noise = null;

export function startAudio() {
  if (typeof window === "undefined") return false;
  if (!ctx) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return false;
    ctx = new Context();
    master = ctx.createGain();
    master.gain.value = 0.5;
    const limiter = ctx.createDynamicsCompressor();
    master.connect(limiter).connect(ctx.destination);
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  }
  if (ctx.state === "suspended") ctx.resume();
  return true;
}

const SOUNDS = {
  paddle: { pitch: 760, ring: 0.075, click: 2100, q: 1.1, body: 0.55, snap: 0.35 },
  table: { pitch: 1250, ring: 0.05, click: 3600, q: 1.6, body: 0.4, snap: 0.45 },
};

/** `pan` from -1 (left) to 1, `level` from 0 to 1. */
export function tock(kind, pan = 0, level = 1) {
  if (!ctx || ctx.state !== "running") return;
  const s = SOUNDS[kind];
  const t = ctx.currentTime;
  const out = ctx.createGain();
  out.gain.value = level;
  if (ctx.createStereoPanner) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(panner).connect(master);
  } else {
    out.connect(master);
  }

  const osc = ctx.createOscillator();
  osc.type = "sine";
  const pitch = s.pitch * (0.94 + Math.random() * 0.12);
  osc.frequency.setValueAtTime(pitch * 1.3, t);
  osc.frequency.exponentialRampToValueAtTime(pitch, t + 0.015);
  const body = ctx.createGain();
  body.gain.setValueAtTime(0.0001, t);
  body.gain.exponentialRampToValueAtTime(s.body, t + 0.002);
  body.gain.exponentialRampToValueAtTime(0.0001, t + s.ring);
  osc.connect(body).connect(out);
  osc.start(t);
  osc.stop(t + s.ring + 0.02);

  const src = ctx.createBufferSource();
  src.buffer = noise;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = s.click;
  band.Q.value = s.q;
  const snap = ctx.createGain();
  snap.gain.setValueAtTime(s.snap, t);
  snap.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
  src.connect(band).connect(snap).connect(out);
  src.start(t);
  src.stop(t + 0.05);
}
