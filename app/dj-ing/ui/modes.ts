/**
 * The three ways to play the booth. The physics and the sound are identical in all three: only what the
 * overlay shows changes, and every part of the overlay asks this table before it shows anything.
 */

export const MODES = ["pro", "wannabe", "notdj"] as const;
export type Mode = (typeof MODES)[number];

/** The labels, exactly as the brief has them. */
export const MODE_LABEL: Record<Mode, string> = {
  pro: "1. Professional",
  wannabe: "2. Wanna be DJ",
  notdj: "3. You're not a DJ",
};

/** One line on the intro screen, saying what each shows. */
export const MODE_NOTE: Record<Mode, string> = {
  pro: "Only what the hardware shows: the strobe, the printed fader scale, the meters.",
  wannabe: "Each deck's BPM, live as it plays.",
  notdj: "Waveforms, beat markers, pitch, and hints on tempo and phase.",
};

export type ModeInfo = {
  /** Live BPM per deck, to this many decimals; null: never. */
  bpmDecimals: 1 | 2 | null;
  /** The pitch fader's value in %; otherwise only its position on the printed scale. */
  pitchReadout: boolean;
  waveforms: boolean;
  /** Tempo and phase hints, the lock. */
  alignment: boolean;
  /** The record's BPM on its sleeve, in the crate and when held up. */
  sleeveBpm: boolean;
  /** A mixer knob's reading in dB while it turns (its name shows in every mode). */
  knobValues: boolean;
  /** The first-visit walkthrough. */
  intro: boolean;
};

export const MODE_INFO: Record<Mode, ModeInfo> = {
  pro: { bpmDecimals: null, pitchReadout: false, waveforms: false, alignment: false, sleeveBpm: false, knobValues: false, intro: false },
  wannabe: { bpmDecimals: 1, pitchReadout: false, waveforms: false, alignment: false, sleeveBpm: true, knobValues: true, intro: true },
  notdj: { bpmDecimals: 2, pitchReadout: true, waveforms: true, alignment: true, sleeveBpm: true, knobValues: true, intro: true },
};

const MODE_KEY = "dj-booth.mode";
const INTRO_KEY = "dj-booth.intro";

const storage = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** The mode chosen last time, or "3. You're not a DJ" for a first visit. */
export function loadMode(): Mode {
  const saved = storage()?.getItem(MODE_KEY);
  return MODES.includes(saved as Mode) ? (saved as Mode) : "notdj";
}

export function saveMode(mode: Mode): void {
  try {
    storage()?.setItem(MODE_KEY, mode);
  } catch {
    // private browsing: the choice lasts as long as the page
  }
}

/** Whether the walkthrough has been seen (or skipped) on this browser. */
export const introSeen = () => storage()?.getItem(INTRO_KEY) === "1";

export function markIntroSeen(): void {
  try {
    storage()?.setItem(INTRO_KEY, "1");
  } catch {
    // as above
  }
}

/** A record's exact BPM as a sleeve would print it: 126, 127.5. */
export const sleeveBpm = (bpm: number) => `${Number(bpm.toFixed(2))} BPM`;
