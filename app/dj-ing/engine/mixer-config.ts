/**
 * The shape of mixer.json: what the WARM4's manual doesn't say and has to be set by ear (how hot a record
 * reads, how the pots turn, how much room you hear under the headphones), and the range of each value.
 * /lab/dj puts them on knobs; its Save rewrites mixer.json, which the booth imports. Pure.
 */

import { type Ranges, normalizeConfig } from "./config.ts";

export type MixerConfig = {
  levels: {
    /** A full-scale sine from a deck reads this on the channel meter, with TRIM at 0 (dBV). */
    phonoDbv: number;
    /** A 0 dBV sine at the HOUSE output leaves the speakers at this level (dBFS peak). */
    houseDbfs: number;
    /** The same for the headphone output. */
    phonesDbfs: number;
  };
  laws: {
    /** Volume pots (channels, HOUSE, BOOTH, headphones): gain = position ^ taper. 2.5 ≈ an audio-taper pot. */
    volumeTaper: number;
    /** Channel EQ cut side: dB = min dB × (distance from centre) ^ curve. 1 is linear in dB. */
    eqCurve: number;
    /** The same for the isolator's cut side. */
    isoCurve: number;
    /** Every gain glides to a new knob position with this time constant, so nothing clicks (s). */
    gainTime: number;
  };
  meters: {
    /** LED meter ballistics: rise and fall time constants (s). */
    meterAttack: number;
    meterRelease: number;
  };
  phones: {
    /** With headphones on, the room still leaks in this much quieter (dB)... */
    roomDb: number;
    /** ...and this muffled: the ear cup's low-pass (Hz). */
    muffleHz: number;
    /** Putting headphones on or off crossfades over this time constant (s). */
    switchTime: number;
  };
  limiter: {
    /** The safety limiter's ceiling (dBFS). Below it the limiter passes the sound untouched. */
    ceilingDb: number;
    /** How fast it lets go after catching a peak (s). */
    limiterRelease: number;
  };
};

export const MIXER_RANGES: Ranges<MixerConfig> = {
  levels: {
    phonoDbv: [-12, 18],
    houseDbfs: [-30, 0],
    phonesDbfs: [-30, 0],
  },
  laws: {
    volumeTaper: [1, 4],
    eqCurve: [0.5, 3],
    isoCurve: [0.5, 4],
    gainTime: [0.001, 0.05],
  },
  meters: {
    meterAttack: [0.0005, 0.05],
    meterRelease: [0.05, 2],
  },
  phones: {
    roomDb: [-40, 0],
    muffleHz: [150, 4000],
    switchTime: [0.01, 0.3],
  },
  limiter: {
    ceilingDb: [-6, 0],
    limiterRelease: [0.01, 1],
  },
};

export const normalizeMixer = (input: unknown): MixerConfig => normalizeConfig(MIXER_RANGES, input);
