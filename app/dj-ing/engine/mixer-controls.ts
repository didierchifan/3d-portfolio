/**
 * The Ecler WARM4's front panel as data (manual, "Panel functions"), and the laws that turn its knob
 * positions into gains. A control's id is also the 3D model's node name: `knob_` + the id with its dot as
 * an underscore, so `ch2.bass` is `knob_ch2_bass`. Knob positions run 0 … 1 over the pot's travel; bipolar
 * knobs (TRIM, EQ, isolator, BALANCE) sit at 0 dB in the middle. Pure.
 */

import type { MixerConfig } from "./mixer-config.ts";

export type InputSource = "phono" | "line" | "mic";
export type MeterSource = "house" | "mix" | "booth";
/** The listener, not the mixer: off (room only), on one ear (cue left, room right), or on. */
export type Headphones = "off" | "one-ear" | "on";
export const HEADPHONES: readonly Headphones[] = ["off", "one-ear", "on"];

export const CHANNELS = [1, 2, 3, 4] as const;
export type Channel = (typeof CHANNELS)[number];

/** Deck A plays into channel 2, deck B into channel 3. Channels 1 and 4 have nothing plugged in. */
export const DECK_CHANNEL = [2, 3] as const;

/** Channels 1–2 switch PHONO/LINE, channels 3–4 PHONO/LINE/MIC (manual 8.2.1). */
export const CHANNEL_INPUTS: Record<Channel, readonly InputSource[]> = {
  1: ["phono", "line"],
  2: ["phono", "line"],
  3: ["phono", "line", "mic"],
  4: ["phono", "line", "mic"],
};

type ChannelKnob = "trim" | "high" | "mid" | "bass" | "fxSend" | "volume";
type ChannelButton = "pfl" | "sub" | "fxPost";

export type MixerControls = { [K in `ch${Channel}.${ChannelKnob}`]: number } & {
  [K in `ch${Channel}.${ChannelButton}`]: boolean;
} & { [K in `ch${Channel}.input`]: InputSource } & {
  "iso.bass": number;
  "iso.mid": number;
  "iso.high": number;
  "iso.on": boolean;
  /** What the main meter shows: the HOUSE/MIX/BOOTH switch. */
  meter: MeterSource;
  "fx.pfl": boolean;
  "fx.return": number;
  "sub.frequency": number;
  "sub.level": number;
  "sub.on": boolean;
  house: number;
  booth: number;
  "booth.mono": boolean;
  "booth.balance": number;
  /** PFL (0) … MIX (1). */
  "phones.source": number;
  "phones.volume": number;
};

export type ControlId = keyof MixerControls;

/**
 * On the panel, turnable and pressable, but not in the sound yet: FX send/return, the subharmonic synth,
 * MIC. BOOTH only drives its meter (nobody listens to a booth here).
 */
export const VISUAL_ONLY: ReadonlySet<string> = new Set([
  ...CHANNELS.flatMap((n) => [`ch${n}.fxSend`, `ch${n}.fxPost`, `ch${n}.sub`]),
  "fx.pfl",
  "fx.return",
  "sub.frequency",
  "sub.level",
  "sub.on",
  "booth.mono",
  "booth.balance",
]);

export function defaultControls(): MixerControls {
  const controls: Record<string, number | boolean | string> = {
    "iso.bass": 0.5,
    "iso.mid": 0.5,
    "iso.high": 0.5,
    "iso.on": false,
    meter: "mix",
    "fx.pfl": false,
    "fx.return": 0,
    "sub.frequency": 0.5,
    "sub.level": 0,
    "sub.on": false,
    house: HOUSE_UNITY,
    booth: 0,
    "booth.mono": false,
    "booth.balance": 0.5,
    "phones.source": 0,
    "phones.volume": HOUSE_UNITY,
  };
  for (const n of CHANNELS) {
    Object.assign(controls, {
      [`ch${n}.input`]: "phono",
      [`ch${n}.trim`]: 0.5,
      [`ch${n}.high`]: 0.5,
      [`ch${n}.mid`]: 0.5,
      [`ch${n}.bass`]: 0.5,
      [`ch${n}.fxSend`]: 0,
      [`ch${n}.volume`]: 0,
      [`ch${n}.pfl`]: false,
      [`ch${n}.sub`]: false,
      [`ch${n}.fxPost`]: false,
    });
  }
  return controls as MixerControls;
}

/** A knob's position where its gain is 0 dB. */
export const isBipolar = (id: string) => /\.(trim|high|mid|bass|balance)$/.test(id);

// ---- the laws -------------------------------------------------------------------------------------------

export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const gainToDb = (gain: number) => (gain > 0 ? 20 * Math.log10(gain) : -Infinity);

/** TRIM: ±15 dB, linear in dB. */
export const TRIM_DB = 15;
/** Channel EQ (manual 9.1): HIGH and BASS +10/−30 dB, MID +10/−25 dB. */
export const EQ_DB = { high: [-30, 10], mid: [-25, 10], bass: [-30, 10] } as const;
/** Isolator: HIGH and BASS +12/−70 dB, MID +12/−40 dB. */
export const ISO_DB = { high: [-70, 12], mid: [-40, 12], bass: [-70, 12] } as const;
/** Volume pots fully clockwise. A channel at max is unity; the outputs have 6 dB above unity. */
export const CHANNEL_MAX_DB = 0;
export const OUTPUT_MAX_DB = 6;
/** Where an output pot (HOUSE, BOOTH, headphones) is at unity with the default taper. */
export const HOUSE_UNITY = 0.76;

export const trimDb = (p: number) => (p - 0.5) * 2 * TRIM_DB;

/** A bipolar tone knob: 0 dB in the middle, boost linear in dB, cut along `curve` (1 = linear in dB). */
export function toneDb(p: number, [minDb, maxDb]: readonly [number, number], curve: number): number {
  if (p >= 0.5) return (p - 0.5) * 2 * maxDb;
  return minDb * Math.pow((0.5 - p) * 2, curve);
}

/** A volume pot: silent at 0, `maxDb` fully clockwise. */
export function volumeGain(p: number, taper: number, maxDb = CHANNEL_MAX_DB): number {
  if (p <= 0) return 0;
  return Math.pow(Math.min(p, 1), taper) * dbToGain(maxDb);
}

/** The headphone SOURCE knob: PFL fully left, MIX only fully right, an equal-power blend between. */
export function sourceGains(p: number): { cue: number; mix: number } {
  if (p <= 0) return { cue: 1, mix: 0 };
  if (p >= 1) return { cue: 0, mix: 1 };
  return { cue: Math.cos((p * Math.PI) / 2), mix: Math.sin((p * Math.PI) / 2) };
}

/** BOOTH balance: centre passes both sides, a side turns the other one down to silence. */
export function balanceGains(p: number): { left: number; right: number } {
  return { left: Math.min(1, 2 - 2 * p), right: Math.min(1, 2 * p) };
}

/** What a channel's knobs do to its sound, in dB (or linear for the fader), for the lab's readouts. */
export function knobReading(id: ControlId, p: number, config: MixerConfig): string {
  const [, key] = id.split(".");
  const signedDb = (db: number) =>
    db === -Infinity || db < -99 ? "−∞ dB" : `${db < -0.05 ? "−" : db > 0.05 ? "+" : "±"}${Math.abs(db).toFixed(1)} dB`;
  if (key === "trim") return signedDb(trimDb(p));
  if (id.startsWith("ch") && (key === "high" || key === "mid" || key === "bass"))
    return signedDb(toneDb(p, EQ_DB[key], config.laws.eqCurve));
  if (id.startsWith("iso.") && (key === "high" || key === "mid" || key === "bass"))
    return signedDb(toneDb(p, ISO_DB[key], config.laws.isoCurve));
  if (key === "volume" && id.startsWith("ch")) return signedDb(gainToDb(volumeGain(p, config.laws.volumeTaper)));
  if (id === "house" || id === "booth" || id === "phones.volume")
    return signedDb(gainToDb(volumeGain(p, config.laws.volumeTaper, OUTPUT_MAX_DB)));
  if (id === "phones.source") return p <= 0 ? "PFL" : p >= 1 ? "MIX" : `${Math.round((1 - p) * 100)}% PFL`;
  if (id === "booth.balance") return p === 0.5 ? "C" : p < 0.5 ? `L ${Math.round((0.5 - p) * 200)}` : `R ${Math.round((p - 0.5) * 200)}`;
  return `${(p * 10).toFixed(1)}`;
}

// ---- the meters ------------------------------------------------------------------------------------------

/** Channel meters: 12 LEDs, as printed on the panel (dBV). */
export const CHANNEL_METER_DB = [-38, -30, -20, -10, -8, -4, -2, 0, 2, 4, 8, 10] as const;
/** The HOUSE/MIX/BOOTH meter: 12 LEDs a side (dBV). */
export const MAIN_METER_DB = [-30, -20, -14, -8, -4, -2, 0, 2, 4, 8, 14, 20] as const;

/** How many LEDs a level lights. */
export function ledsLit(db: number, scale: readonly number[]): number {
  let lit = 0;
  while (lit < scale.length && db >= scale[lit]) lit++;
  return lit;
}

/** The meter values the mixer reports, in this order (dBV, except the limiter's gain in dB). */
export const METER = {
  /** Channels 1–4, pre-fader. */
  channel: 0,
  mixL: 4,
  mixR: 5,
  houseL: 6,
  houseR: 7,
  boothL: 8,
  boothR: 9,
  /** The safety limiter's gain right now: 0 dB when it isn't touching the sound. */
  limiter: 10,
  size: 11,
} as const;
