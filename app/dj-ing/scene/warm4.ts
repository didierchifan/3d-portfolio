/**
 * The Ecler WARM4 as numbers, measured from the user's photo of their mixer (986 × 1102 px, 0.368 mm/px)
 * and checked against the manual's mechanical drawing (340 × 372 mm, 81 mm high on 4.4 mm feet, the
 * tallest knobs 15.5 mm above the panel). Millimetres in the mixer's frame: x to the right, z towards the
 * DJ, y up from the table, origin at the centre of the body. Every control here is one of the mixer's
 * controls (engine/mixer-controls), and the 3D node of each is named from its id. Pure: no three.js.
 */

import {
  CHANNELS,
  CHANNEL_INPUTS,
  type Channel,
  type ControlId,
  type InputSource,
  type MeterSource,
  type MixerControls,
} from "../engine/mixer-controls.ts";

export const WARM4 = {
  width: 340,
  depth: 372,
  feet: 4.4,
  body: 81,
  /** The panel's face above the table. */
  top: 85.4,
  /** The faceplate between the wooden cheeks. */
  panel: { width: 320, thickness: 2 },
  /** Solid wood sides, standing a little proud of the panel. */
  cheek: { width: 10, over: 1.2 },
} as const;

export type KnobId = { [K in ControlId]: MixerControls[K] extends number ? K : never }[ControlId];
export type ButtonId = { [K in ControlId]: MixerControls[K] extends boolean ? K : never }[ControlId];

/** Three knob sizes, all aluminium caps on black knurled skirts. Diameters and heights in mm. */
export type KnobSize = "s" | "m" | "l";
export const KNOB: Record<KnobSize, { cap: number; skirt: number; shoulder: number; height: number; dots: number; dot: number }> = {
  /** TRIM, SEND FX and the small knobs of the master section. */
  s: { cap: 11.8, skirt: 16.6, shoulder: 6.2, height: 12, dots: 10, dot: 0.6 },
  /** The channel EQ, HOUSE and BOOTH. */
  m: { cap: 14.7, skirt: 22.9, shoulder: 7.2, height: 14, dots: 12.9, dot: 0.75 },
  /** The isolator and the four channel volumes. */
  l: { cap: 23.2, skirt: 31.7, shoulder: 8.2, height: 15.5, dots: 18.7, dot: 0.95 },
};

/** A pot turns 300°: 11 printed dots, one every 30°, from 7 o'clock to 5 o'clock. */
export const DOTS = 11;

export type KnobSpot = {
  id: KnobId;
  x: number;
  z: number;
  size: KnobSize;
  /** Printed under the knob. */
  label: string;
  /** Printed at the two ends of its travel. */
  ends?: [string, string];
  /** Printed above it (BALANCE's centre). */
  over?: string;
  /** Where it belongs, for the readout ("CH 2", "ISOLATOR"). */
  group: string;
};

export type ButtonSpot = { id: ButtonId; x: number; z: number; label: string; labelAt: "right" | "above"; boxed?: boolean; group: string };

export type SwitchSpot = {
  id: ControlId;
  x: number;
  z: number;
  axis: "x" | "z";
  /** The values it selects, in order along its axis, and the lever's offset (mm) at each. */
  values: readonly (InputSource | MeterSource | boolean)[];
  offsets: readonly number[];
  /** The slot's size, along and across the axis. */
  slot: [number, number];
  group: string;
};

// ── where things are ─────────────────────────────────────────────────────────────────────────────────

/** The four channel strips' centre lines. */
export const CH_X: Record<Channel, number> = { 1: -119.9, 2: -65.3, 3: -10.8, 4: 44.1 };
/** The FX / meter / subharmonic column, and the outputs column. */
export const MASTER_X = 89.1;
export const OUT_X = 133.1;
/** Rows down a channel strip. */
export const ROW = { number: -155.9, input: -147.6, trim: -125.8, high: -95.4, mid: -63, bass: -30.8, sub: -4.6, fxSend: 17.6, pfl: 43 } as const;
/** The isolator's knobs, and the channel volumes along the front. */
export const ISO = { bass: -102.2, mid: -42.6, high: 17, z: 92.8, crossovers: [-72.4, -12.9] as const, on: { x: 52.4, z: 77.7 } } as const;
export const VOLUME_X: Record<Channel, number> = { 1: -124.3, 2: -69.7, 3: -15.1, 4: 39.1 };
export const VOLUME_Z = 148.4;

const channelKnobs = (n: Channel): KnobSpot[] => {
  const x = CH_X[n];
  const group = `CH ${n}`;
  return [
    { id: `ch${n}.trim`, x, z: ROW.trim, size: "s", label: "TRIM", ends: ["-15", "+15"], group },
    { id: `ch${n}.high`, x, z: ROW.high, size: "m", label: "HIGH", ends: ["OFF", "+10"], group },
    { id: `ch${n}.mid`, x, z: ROW.mid, size: "m", label: "MID", ends: ["OFF", "+10"], group },
    { id: `ch${n}.bass`, x, z: ROW.bass, size: "m", label: "BASS", ends: ["OFF", "+10"], group },
    { id: `ch${n}.fxSend`, x, z: ROW.fxSend, size: "s", label: "SEND FX", ends: ["0", "10"], group },
    { id: `ch${n}.volume`, x: VOLUME_X[n], z: VOLUME_Z, size: "l", label: `CHANNEL ${n}`, group },
  ];
};

export const KNOBS: readonly KnobSpot[] = [
  ...CHANNELS.flatMap(channelKnobs),
  { id: "iso.bass", x: ISO.bass, z: ISO.z, size: "l", label: "BASS", ends: ["-∞", "+12dB"], group: "ISOLATOR" },
  { id: "iso.mid", x: ISO.mid, z: ISO.z, size: "l", label: "MID", ends: ["-∞", "+12dB"], group: "ISOLATOR" },
  { id: "iso.high", x: ISO.high, z: ISO.z, size: "l", label: "HIGH", ends: ["-∞", "+12dB"], group: "ISOLATOR" },
  { id: "fx.return", x: MASTER_X, z: -3.7, size: "s", label: "FX RETURN", ends: ["0", "10"], group: "FX" },
  { id: "sub.frequency", x: MASTER_X, z: 31.2, size: "s", label: "FREQUENCY", ends: ["25Hz", "60Hz"], group: "SUBHARMONIC" },
  { id: "sub.level", x: MASTER_X, z: 68.9, size: "s", label: "LEVEL", ends: ["0", "10"], group: "SUBHARMONIC" },
  { id: "house", x: OUT_X, z: -95.7, size: "m", label: "HOUSE", ends: ["0", "10"], group: "OUTPUT" },
  { id: "booth", x: OUT_X, z: -54.9, size: "m", label: "BOOTH", ends: ["0", "10"], group: "OUTPUT" },
  { id: "booth.balance", x: OUT_X, z: -4.4, size: "s", label: "BALANCE", ends: ["L", "R"], over: "C", group: "BOOTH" },
  { id: "phones.source", x: OUT_X, z: 31.6, size: "s", label: "SOURCE", ends: ["PFL", "MIX"], group: "PHONES" },
  { id: "phones.volume", x: OUT_X, z: 69, size: "s", label: "VOLUME", ends: ["0", "10"], group: "PHONES" },
];

export const BUTTONS: readonly ButtonSpot[] = [
  ...CHANNELS.flatMap((n): ButtonSpot[] => [
    { id: `ch${n}.sub`, x: CH_X[n] + 2.2, z: ROW.sub, label: "SUB", labelAt: "right", boxed: true, group: `CH ${n}` },
    { id: `ch${n}.pfl`, x: CH_X[n] + 2, z: ROW.pfl, label: "PFL", labelAt: "right", group: `CH ${n}` },
  ]),
  { id: "iso.on", x: ISO.on.x, z: ISO.on.z, label: "ON", labelAt: "above", group: "ISOLATOR" },
  { id: "fx.pfl", x: MASTER_X, z: -25.7, label: "FX PFL", labelAt: "right", group: "FX" },
  { id: "sub.on", x: MASTER_X + 0.2, z: 92.4, label: "ON", labelAt: "right", group: "SUBHARMONIC" },
  { id: "booth.mono", x: OUT_X, z: -26.3, label: "L + R", labelAt: "right", group: "BOOTH" },
];

/** Push buttons: a rubber cap in a black collar. Latching: an engaged one stays down and lights. */
export const BUTTON = { cap: 10, collar: 12.6, height: 4.6, down: 2.2 } as const;

export const SWITCHES: readonly SwitchSpot[] = [
  ...CHANNELS.map(
    (n): SwitchSpot => ({
      id: `ch${n}.input`,
      x: CH_X[n],
      z: ROW.input,
      axis: "x",
      values: CHANNEL_INPUTS[n],
      offsets: CHANNEL_INPUTS[n].length === 2 ? [-3.2, 3.2] : [-3.4, 0, 3.4],
      slot: [12, 5.4],
      group: `CH ${n}`,
    })
  ),
  ...CHANNELS.map(
    (n): SwitchSpot => ({
      id: `ch${n}.fxPost`,
      x: CH_X[n] - 14.8,
      z: ROW.fxSend - 0.2,
      axis: "z",
      // PRE up (away from the DJ), POST down
      values: [false, true],
      offsets: [-1.5, 1.5],
      slot: [6, 3.6],
      group: `CH ${n}`,
    })
  ),
  { id: "meter", x: 88.7, z: -41.9, axis: "x", values: ["house", "mix", "booth"], offsets: [-4, 0, 4], slot: [14, 5.2], group: "METER" },
];

/** LED columns: 12 LEDs from the bottom (towards the DJ) up, aligned with the printed scale. */
export const LED = { first: -58.6, step: -5.54, count: 12, size: [1.5, 4.2] as [number, number] } as const;
export const METERS = {
  channel: (n: Channel) => ({ x: CH_X[n] - 18.3 }),
  main: { left: 79.5, right: 98.5 },
} as const;
export const ledZ = (i: number) => LED.first + i * LED.step;

/** Single LEDs: the power ON (green), the subharmonic's three-step meter. */
export const POWER_LED = { x: OUT_X, z: -116.2 } as const;
export const SUB_LEDS = [
  { x: 81.5, z: 52.7, tone: "green" },
  { x: 89.2, z: 52.7, tone: "amber" },
  { x: 96.5, z: 52.7, tone: "red" },
] as const;

/** Sockets on the panel. */
export const JACKS = {
  phonesMini: { x: OUT_X, z: 137.6 },
  phones: { x: OUT_X, z: 157.8 },
  mic: { x: 86.9, z: -150.2 },
  recL: { x: 125, z: -148.3 },
  recR: { x: 139.8, z: -148.3 },
} as const;

/** Faceplate screws, as on the user's mixer. */
export const SCREWS: readonly [number, number][] = [
  [-153.2, -179.4],
  [0.3, -179.4],
  [153.2, -179.4],
  [-153.2, -63.5],
  [153.2, -63.5],
  [17.3, -4.6],
  [-153.2, 63.3],
  [153.2, 63.3],
  [-153.2, 179.9],
  [0.3, 179.9],
  [153.2, 179.9],
];

/** Printed lines: [x0, z0, x1, z1]. */
export const LINES: readonly [number, number, number, number][] = [
  // between the channel strips
  [-95.7, -160, -95.7, 50.5],
  [-41.3, -160, -41.3, 50.5],
  [12.9, -160, 12.9, 50.5],
  // above and below the isolator
  [-147.5, 54.8, 63.1, 54.8],
  [-147.5, 121.4, 63.1, 121.4],
  // between the channel volumes
  [-95.3, 126, -95.3, 177],
  [-40.4, 126, -40.4, 177],
  [12.4, 126, 12.4, 177],
  // the master section's edges
  [66.4, -138.3, 66.4, 170.4],
  [112.7, -158.4, 112.7, 170.4],
  // across the master and output columns
  [72.1, -130.5, 106.2, -130.5],
  [72.1, -35.1, 106.2, -35.1],
  [115.4, -130.5, 150.1, -130.5],
  [115.4, 16.7, 150, 16.7],
  // channel 4's MIC to its socket
  [58.5, -147.6, 75.5, -147.6],
  // SOURCE to VOLUME, VOLUME to the headphones
  [132.4, 47.6, 132.4, 57.8],
  [132.4, 86.7, 132.4, 120.7],
  [132.4, 143.4, 132.4, 149],
];

/** The subharmonic synth's printed box. */
export const SUB_BOX = { x0: 70, z0: 16.7, x1: 108.8, z1: 102, radius: 3 } as const;

/** How far a control reaches from its centre, mm: what a neighbour's hit area must keep clear of. */
export function reach(spot: KnobSpot | ButtonSpot | SwitchSpot): number {
  if ("size" in spot) return KNOB[spot.size].skirt / 2;
  if ("slot" in spot) return Math.max(...spot.slot) / 2;
  return BUTTON.collar / 2;
}

/**
 * A knob's hit area: generous, out to a little past its printed dots, but never over a neighbour, and
 * never smaller than the knob itself.
 */
export function knobHitRadius(spot: KnobSpot): number {
  const own = KNOB[spot.size].dots + 2.5;
  let room = Infinity;
  for (const other of [...KNOBS, ...BUTTONS, ...SWITCHES]) {
    if (other === spot) continue;
    const d = Math.hypot(other.x - spot.x, other.z - spot.z);
    const theirs = "size" in other ? Math.min(KNOB[other.size].dots + 2.5, d / 2) : reach(other);
    room = Math.min(room, d - theirs - 0.5);
  }
  return Math.max(KNOB[spot.size].skirt / 2, Math.min(own, room));
}

/** The 3D node a control's model hangs from. */
export const nodeName = (kind: "knob" | "button" | "switch", id: string) => `${kind}_${id.replace(".", "_")}`;
