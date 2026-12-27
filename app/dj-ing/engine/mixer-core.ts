/**
 * The WARM4's signal path, sample by sample, and the listener at the end of it. Pure: the mixer worklet is
 * a thin shell around it, and the tests render through it in Node.
 *
 *   input (a deck is heard on PHONO only) → TRIM → 20 Hz anti-rumble → EQ ─┬─ meter (pre-fader)
 *                                                                          ├─ PFL → cue bus
 *                                                                          └─ volume → mix bus
 *   mix bus → [subharmonic synth, later] → isolator ─┬─ MIX meter
 *                                                    ├─ HOUSE → the room
 *                                                    ├─ BOOTH (its meter only)
 *                                                    └─ SOURCE, with the cue bus → VOLUME → headphones
 *   room and headphones → the listener (headphones off, on one ear, on) → safety limiter → the speakers
 *
 * Inside, samples are volts (a 0 dBV sine has a peak of √2). Every gain glides to its knob's value per
 * sample, so no knob, switch or button ever clicks.
 */

import { ChannelEq, Isolator } from "./crossover.ts";
import { BUTTERWORTH_Q, Biquad, highpass, lowpass } from "./filters.ts";
import { Limiter } from "./limiter.ts";
import type { MixerConfig } from "./mixer-config.ts";
import {
  CHANNELS,
  type ControlId,
  EQ_DB,
  type Headphones,
  ISO_DB,
  METER,
  type MixerControls,
  OUTPUT_MAX_DB,
  balanceGains,
  dbToGain,
  sourceGains,
  toneDb,
  trimDb,
  volumeGain,
} from "./mixer-controls.ts";

export type MixerCommand =
  | { type: "set"; id: ControlId; value: MixerControls[ControlId] }
  | { type: "headphones"; state: Headphones }
  | { type: "config"; config: MixerConfig };

/** The meters (METER order, dBV), about every 11 ms, about the moment `time` (AudioContext seconds). */
export type MixerMeters = { type: "meters"; time: number; levels: Float32Array };

/**
 * Where the WARM4's analogue subharmonic synth plugs in when it's built: the SUB-enabled channels'
 * post-fader sum goes in, its sub-octave (25–60 Hz from 50–120 Hz) comes out and joins the mix before the
 * isolator. Its controls (SUB buttons, FREQUENCY, LEVEL, ON) are already in MixerControls.
 */
export interface SubharmonicStage {
  process(input: number): number;
  configure(controls: MixerControls): void;
  reset(): void;
}

/** The anti-rumble high-pass (manual 8.2.5): 20 Hz, second order. */
const RUMBLE_HZ = 20;
/** No meter reads below this. */
const FLOOR_DB = -120;

// Gain slots: six per channel, then the master section, then the listener's weights.
const PER_CHANNEL = 6;
const IN = 0;
const BASS = 1;
const MID = 2;
const HIGH = 3;
const PFL = 4;
const VOLUME = 5;
const ISO_BASS = 24;
const ISO_MID = 25;
const ISO_HIGH = 26;
const HOUSE = 27;
const BOOTH_L = 28;
const BOOTH_R = 29;
const BOOTH_MONO = 30;
const CUE = 31;
const MIX = 32;
const PHONES = 33;
const ROOM = 34;
const ROOM_RIGHT = 35;
const CUE_BOTH = 36;
const CUE_LEFT = 37;
const MUFFLED_L = 38;
const MUFFLED_R = 39;
const SLOTS = 40;

class Strip {
  readonly rumbleL: Biquad;
  readonly rumbleR: Biquad;
  readonly eqL: ChannelEq;
  readonly eqR: ChannelEq;

  constructor(sampleRate: number) {
    const rumble = highpass(RUMBLE_HZ, BUTTERWORTH_Q, sampleRate);
    this.rumbleL = new Biquad(rumble);
    this.rumbleR = new Biquad(rumble);
    this.eqL = new ChannelEq(sampleRate);
    this.eqR = new ChannelEq(sampleRate);
  }
}

const toDbv = (volts: number) => (volts > 0 ? Math.max(FLOOR_DB, 20 * Math.log10(volts / Math.SQRT2)) : FLOOR_DB);

export class MixerCore {
  /** Delay through the mixer (the limiter's look-ahead), in samples. */
  readonly latency: number;
  /** Not built yet: see SubharmonicStage. */
  subharmonic: SubharmonicStage | null = null;

  private readonly sampleRate: number;
  private readonly controls: MixerControls;
  private config: MixerConfig;
  private headphones: Headphones;
  private readonly gain = new Float64Array(SLOTS);
  private readonly target = new Float64Array(SLOTS);
  private readonly speed = new Float64Array(SLOTS);
  private readonly strips: Strip[];
  private readonly subOn = [false, false, false, false];
  private readonly isoL: Isolator;
  private readonly isoR: Isolator;
  private readonly muffleL: Biquad;
  private readonly muffleR: Biquad;
  private readonly limiter: Limiter;
  /** Meter envelopes in volts: four channels, then MIX, HOUSE and BOOTH, left and right. */
  private readonly env = new Float64Array(10);
  private attack = 0;
  private release = 0;
  private roomScale = 0;
  private phonesScale = 0;
  /** The lowest limiter gain since the last meter report. */
  private limiterLow = 1;

  constructor(sampleRate: number, config: MixerConfig, controls: MixerControls, headphones: Headphones = "off") {
    this.sampleRate = sampleRate;
    this.controls = { ...controls };
    this.config = config;
    this.headphones = headphones;
    this.strips = CHANNELS.map(() => new Strip(sampleRate));
    this.isoL = new Isolator(sampleRate);
    this.isoR = new Isolator(sampleRate);
    const muffle = lowpass(config.phones.muffleHz, BUTTERWORTH_Q, sampleRate);
    this.muffleL = new Biquad(muffle);
    this.muffleR = new Biquad(muffle);
    this.limiter = new Limiter(sampleRate, config.limiter.ceilingDb, config.limiter.limiterRelease);
    this.latency = this.limiter.latency;
    this.configure(config);
    this.retarget();
    this.gain.set(this.target);
  }

  command(command: MixerCommand): void {
    if (command.type === "set") (this.controls as Record<string, unknown>)[command.id] = command.value;
    else if (command.type === "headphones") this.headphones = command.state;
    else this.configure(command.config);
    this.retarget();
  }

  private configure(config: MixerConfig): void {
    this.config = config;
    const perSample = (time: number) => 1 - Math.exp(-1 / (time * this.sampleRate));
    this.speed.fill(perSample(config.laws.gainTime));
    this.speed.fill(perSample(config.phones.switchTime), ROOM);
    this.attack = perSample(config.meters.meterAttack);
    this.release = perSample(config.meters.meterRelease);
    this.roomScale = dbToGain(config.levels.houseDbfs) / Math.SQRT2;
    this.phonesScale = dbToGain(config.levels.phonesDbfs) / Math.SQRT2;
    const muffle = lowpass(config.phones.muffleHz, BUTTERWORTH_Q, this.sampleRate);
    this.muffleL.set(muffle);
    this.muffleR.set(muffle);
    this.limiter.configure(config.limiter.ceilingDb, config.limiter.limiterRelease);
  }

  /** Every gain the knobs, the listener and the config ask for. The gains glide there per sample. */
  private retarget(): void {
    const c = this.controls;
    const { laws, levels, phones } = this.config;
    const t = this.target;
    const phono = Math.SQRT2 * dbToGain(levels.phonoDbv);
    CHANNELS.forEach((n, i) => {
      const at = i * PER_CHANNEL;
      // A turntable is only heard on PHONO: on LINE and MIC nothing is plugged in.
      t[at + IN] = c[`ch${n}.input`] === "phono" ? phono * dbToGain(trimDb(c[`ch${n}.trim`])) : 0;
      t[at + BASS] = dbToGain(toneDb(c[`ch${n}.bass`], EQ_DB.bass, laws.eqCurve));
      t[at + MID] = dbToGain(toneDb(c[`ch${n}.mid`], EQ_DB.mid, laws.eqCurve));
      t[at + HIGH] = dbToGain(toneDb(c[`ch${n}.high`], EQ_DB.high, laws.eqCurve));
      t[at + PFL] = c[`ch${n}.pfl`] ? 1 : 0;
      t[at + VOLUME] = volumeGain(c[`ch${n}.volume`], laws.volumeTaper);
      this.subOn[i] = c[`ch${n}.sub`];
    });
    // Off, the isolator stays in the path at 0 dB (flat), so ON never jumps the phase.
    const iso = c["iso.on"];
    t[ISO_BASS] = iso ? dbToGain(toneDb(c["iso.bass"], ISO_DB.bass, laws.isoCurve)) : 1;
    t[ISO_MID] = iso ? dbToGain(toneDb(c["iso.mid"], ISO_DB.mid, laws.isoCurve)) : 1;
    t[ISO_HIGH] = iso ? dbToGain(toneDb(c["iso.high"], ISO_DB.high, laws.isoCurve)) : 1;
    t[HOUSE] = volumeGain(c.house, laws.volumeTaper, OUTPUT_MAX_DB);
    const booth = volumeGain(c.booth, laws.volumeTaper, OUTPUT_MAX_DB);
    const balance = balanceGains(c["booth.balance"]);
    t[BOOTH_L] = booth * balance.left;
    t[BOOTH_R] = booth * balance.right;
    t[BOOTH_MONO] = c["booth.mono"] ? 1 : 0;
    const source = sourceGains(c["phones.source"]);
    t[CUE] = source.cue;
    t[MIX] = source.mix;
    t[PHONES] = volumeGain(c["phones.volume"], laws.volumeTaper, OUTPUT_MAX_DB);
    // The listener: the room from HOUSE, the cue from the headphone output.
    const h = this.headphones;
    const under = dbToGain(phones.roomDb);
    t[ROOM] = h === "off" ? 1 : 0;
    t[ROOM_RIGHT] = h === "one-ear" ? 1 : 0;
    t[CUE_BOTH] = h === "on" ? 1 : 0;
    t[CUE_LEFT] = h === "one-ear" ? 1 : 0;
    t[MUFFLED_L] = h === "off" ? 0 : under;
    t[MUFFLED_R] = h === "on" ? under : 0;
    this.subharmonic?.configure(c);
  }

  /** Renders one block. `inputs[i]` is channel i + 1's input: stereo, or empty when nothing is plugged in. */
  process(inputs: ReadonlyArray<ReadonlyArray<Float32Array>>, outL: Float32Array, outR: Float32Array, frames: number): void {
    const g = this.gain;
    const t = this.target;
    const speed = this.speed;
    let gliding = false;
    for (let s = 0; s < SLOTS; s++) {
      if (Math.abs(t[s] - g[s]) > 1e-9) gliding = true;
      else g[s] = t[s];
    }
    const env = this.env;
    const attack = this.attack;
    const release = this.release;
    const strips = this.strips;
    const sub = this.subharmonic;
    const limiter = this.limiter;
    const roomScale = this.roomScale;
    const phonesScale = this.phonesScale;
    let limiterLow = this.limiterLow;

    for (let i = 0; i < frames; i++) {
      if (gliding) for (let s = 0; s < SLOTS; s++) g[s] += (t[s] - g[s]) * speed[s];

      let mixL = 0;
      let mixR = 0;
      let cueL = 0;
      let cueR = 0;
      let subIn = 0;
      for (let c = 0; c < 4; c++) {
        const input = inputs[c];
        let level = 0;
        if (input && input.length > 0) {
          const strip = strips[c];
          const at = c * PER_CHANNEL;
          const gainIn = g[at + IN];
          const inL = input[0][i] * gainIn;
          const inR = (input.length > 1 ? input[1] : input[0])[i] * gainIn;
          const xL = strip.eqL.process(strip.rumbleL.process(inL), g[at + BASS], g[at + MID], g[at + HIGH]);
          const xR = strip.eqR.process(strip.rumbleR.process(inR), g[at + BASS], g[at + MID], g[at + HIGH]);
          level = Math.max(Math.abs(xL), Math.abs(xR));
          cueL += xL * g[at + PFL];
          cueR += xR * g[at + PFL];
          const volume = g[at + VOLUME];
          mixL += xL * volume;
          mixR += xR * volume;
          if (sub && this.subOn[c]) subIn += (xL + xR) * 0.5 * volume;
        }
        env[c] += (level - env[c]) * (level > env[c] ? attack : release);
      }
      if (sub) {
        const s = sub.process(subIn);
        mixL += s;
        mixR += s;
      }

      const isoL = this.isoL.process(mixL, g[ISO_BASS], g[ISO_MID], g[ISO_HIGH]);
      const isoR = this.isoR.process(mixR, g[ISO_BASS], g[ISO_MID], g[ISO_HIGH]);
      const houseL = isoL * g[HOUSE];
      const houseR = isoR * g[HOUSE];
      const mono = (isoL + isoR) * 0.5;
      const boothL = (isoL + (mono - isoL) * g[BOOTH_MONO]) * g[BOOTH_L];
      const boothR = (isoR + (mono - isoR) * g[BOOTH_MONO]) * g[BOOTH_R];
      follow(env, 4, Math.abs(isoL), attack, release);
      follow(env, 5, Math.abs(isoR), attack, release);
      follow(env, 6, Math.abs(houseL), attack, release);
      follow(env, 7, Math.abs(houseR), attack, release);
      follow(env, 8, Math.abs(boothL), attack, release);
      follow(env, 9, Math.abs(boothR), attack, release);

      // the listener
      const roomL = houseL * roomScale;
      const roomR = houseR * roomScale;
      const phones = g[PHONES] * phonesScale;
      const phonesL = (cueL * g[CUE] + isoL * g[MIX]) * phones;
      const phonesR = (cueR * g[CUE] + isoR * g[MIX]) * phones;
      const muffledL = this.muffleL.process(roomL);
      const muffledR = this.muffleR.process(roomR);
      const left = roomL * g[ROOM] + phonesL * g[CUE_BOTH] + (phonesL + phonesR) * 0.5 * g[CUE_LEFT] + muffledL * g[MUFFLED_L];
      const right = roomR * g[ROOM] + (roomL + roomR) * 0.5 * g[ROOM_RIGHT] + phonesR * g[CUE_BOTH] + muffledR * g[MUFFLED_R];

      limiter.process(left, right);
      outL[i] = limiter.left;
      outR[i] = limiter.right;
      if (limiter.gain < limiterLow) limiterLow = limiter.gain;
    }
    this.limiterLow = limiterLow;
  }

  /** The meters now, in METER order. Starts a new limiter reading. */
  meters(): Float32Array {
    const levels = new Float32Array(METER.size);
    for (let k = 0; k < 10; k++) levels[k] = toDbv(this.env[k]);
    levels[METER.limiter] = 20 * Math.log10(this.limiterLow);
    this.limiterLow = this.limiter.gain;
    return levels;
  }
}

function follow(env: Float64Array, k: number, level: number, attack: number, release: number): void {
  env[k] += (level - env[k]) * (level > env[k] ? attack : release);
}
