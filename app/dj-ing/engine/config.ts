/**
 * The shape of physics.json, the one file that holds every constant of the decks' feel (and of the
 * vinyl's surface sound), and the range each constant may take. /lab/dj puts them on knobs; its Save rewrites physics.json, which the booth
 * imports. Pure: no imports, so the worklet and the Node tests can share it.
 */

export type PhysicsConfig = {
  motor: {
    /** Standstill to 33⅓ rpm at full torque, seconds. The SL-1200MK7 takes about 0.7 s. */
    startTime: number;
    /** 33⅓ rpm to standstill after Stop, seconds. */
    brakeTime: number;
    /** 33⅓ rpm to standstill freewheeling, power off, seconds. */
    coastTime: number;
    /** How quickly the speed servo settles on a new target (pitch move, nudge), seconds. */
    servoTime: number;
  };
  slipmat: {
    /** A record released at standstill catches up with the platter in this time, seconds. */
    catchTime: number;
    /** The record's moment of inertia over the platter's: how much a held record drags the platter. */
    recordInertia: number;
  };
  hand: {
    /** A hand stops a record turning at 33⅓ in this time, seconds. */
    holdTime: number;
    /** When dragging, the record closes the gap to the hand with this time constant, seconds. */
    follow: number;
    /** Hand samples play back this late so their uneven timing evens out, seconds. */
    jitter: number;
    /** Smoothing of the hand's speed, seconds. Kills the zipper of piecewise pointer motion. */
    smooth: number;
    /** The fastest a hand turns a record, in multiples of 33⅓ rpm. */
    maxSpeed: number;
  };
  nudge: {
    /** Full pressure on the platter edge or label changes the speed by this fraction. */
    max: number;
    /** A held key's pressure: where it starts, and how long it takes to reach full, seconds. */
    keyStart: number;
    keyRamp: number;
    /** Dragging along the platter edge: turning this far (radians) is full pressure. */
    edgeTravel: number;
  };
  /** The record's own sound under the needle (surface.ts). */
  surface: {
    /** The switch: 1 plays the surface (hiss, dust, the needle landing), 0 a perfectly silent disc. */
    enabled: number;
    /** Groove hiss at playing speed, dBFS RMS. */
    hissDb: number;
    /** Dust pops per second at playing speed. */
    crackle: number;
    /** The loudest pop, dBFS peak. */
    popDb: number;
    /** The needle landing from a hand, dBFS peak. The cue lever sets it down at a third of that. */
    dropDb: number;
  };
};

export type Range = readonly [min: number, max: number];
/** Every value of a two-level config ({ group: { key: number } }) and the range it may take. */
export type Ranges<T> = { [G in keyof T]: { [K in keyof T[G]]: Range } };

export const RANGES: Ranges<PhysicsConfig> = {
  motor: {
    startTime: [0.2, 3],
    brakeTime: [0.2, 6],
    coastTime: [2, 60],
    servoTime: [0.01, 0.2],
  },
  slipmat: {
    catchTime: [0.03, 1],
    recordInertia: [0, 0.2],
  },
  hand: {
    holdTime: [0.005, 0.2],
    follow: [0.002, 0.05],
    jitter: [0, 0.05],
    smooth: [0.0005, 0.02],
    maxSpeed: [1, 12],
  },
  nudge: {
    max: [0.005, 0.12],
    keyStart: [0, 1],
    keyRamp: [0.02, 2],
    edgeTravel: [0.05, 1.5],
  },
  surface: {
    enabled: [0, 1],
    hissDb: [-90, -40],
    crackle: [0, 12],
    popDb: [-70, -18],
    dropDb: [-70, -12],
  },
};

const clamp = (value: number, [min, max]: Range) => Math.min(max, Math.max(min, value));

/** A complete, in-range config from anything: missing or broken values fall to the middle of their range. */
export function normalizeConfig<T>(ranges: Ranges<T>, input: unknown): T {
  const source = (input ?? {}) as Record<string, Record<string, unknown>>;
  const out = {} as Record<string, Record<string, number>>;
  for (const [group, keys] of Object.entries(ranges) as [string, Record<string, Range>][]) {
    out[group] = {};
    for (const [key, range] of Object.entries(keys)) {
      const value = Number(source[group]?.[key]);
      out[group][key] = Number.isFinite(value) ? clamp(value, range) : (range[0] + range[1]) / 2;
    }
  }
  return out as unknown as T;
}

export const normalizePhysics = (input: unknown): PhysicsConfig => normalizeConfig(RANGES, input);
