/**
 * Where the needle is on a 12" record, and when. The groove is one spiral: a few turns of silent lead-in
 * from the edge, the music at a constant pitch (mm per turn), a fast run-out spiral, and the locked groove
 * that loops for ever. Radius and time map one to one along it, so dropping the needle at the same place
 * gives the same moment, and the arm travels inwards as the record plays.
 *
 * Time is the groove position `t` in source frames: 0 is the first sample of the music, negative is the
 * lead-in, past `frames` is the run-out. The groove is fixed to the record, so at any moment the needle sits
 * where the record's angle θ satisfies θ ≡ 2π·t / turnFrames (mod 2π). Pure: no imports from the DOM.
 */

/** RIAA-ish dimensions of a 12" disc, in mm from the spindle. */
export const DISC = {
  /** The edge (302 mm across). */
  edge: 151,
  /** Where the lead-in groove starts, and where it reaches the first music groove. */
  leadIn: 147.5,
  musicStart: 145.5,
  leadInTurns: 2,
  /** Music groove pitch, mm per turn. Wide, as on a loud DJ cut. */
  pitch: 0.3,
  /** The music never runs closer to the label than this; longer tracks get a finer pitch. */
  musicLimit: 62,
  /** Run-out spiral pitch, mm per turn. */
  leadOutPitch: 8,
  /** The locked groove: 106.4 mm across. */
  locked: 53.2,
  label: 50,
} as const;

export type GrooveMap = {
  /** Source frames per turn of the record at its own speed. */
  turnFrames: number;
  leadInFrames: number;
  frames: number;
  pitch: number;
  musicEnd: number;
  /** Where the run-out spiral reaches the locked groove. Past it, t loops over one turn. */
  lockFrames: number;
};

/** The spiral of one record. `rpm` is the speed it was cut at; `sampleRate` the file's. */
export function grooveMap(frames: number, sampleRate: number, rpm: 33 | 45): GrooveMap {
  const turnFrames = (sampleRate * 60) / (rpm === 33 ? 100 / 3 : 45);
  const musicTurns = frames / turnFrames;
  const pitch = Math.min(DISC.pitch, (DISC.musicStart - DISC.musicLimit) / Math.max(musicTurns, 1));
  const musicEnd = DISC.musicStart - musicTurns * pitch;
  const leadOutTurns = (musicEnd - DISC.locked) / DISC.leadOutPitch;
  return {
    turnFrames,
    leadInFrames: DISC.leadInTurns * turnFrames,
    frames,
    pitch,
    musicEnd,
    lockFrames: frames + leadOutTurns * turnFrames,
  };
}

/** The radius (mm) of the groove at position t. */
export function radiusAt(map: GrooveMap, t: number): number {
  const turns = (frames: number) => frames / map.turnFrames;
  if (t <= -map.leadInFrames) return DISC.leadIn;
  if (t < 0) return DISC.musicStart + (DISC.leadIn - DISC.musicStart) * turns(-t) / DISC.leadInTurns;
  if (t <= map.frames) return DISC.musicStart - turns(t) * map.pitch;
  if (t < map.lockFrames) return map.musicEnd - turns(t - map.frames) * DISC.leadOutPitch;
  return DISC.locked;
}

/** The groove position at a radius, ignoring the angle: the inverse of radiusAt. */
export function timeAtRadius(map: GrooveMap, radius: number): number {
  const r = Math.min(DISC.leadIn, Math.max(DISC.locked, radius));
  if (r > DISC.musicStart)
    return -((r - DISC.musicStart) / (DISC.leadIn - DISC.musicStart)) * DISC.leadInTurns * map.turnFrames;
  if (r >= map.musicEnd) return ((DISC.musicStart - r) / map.pitch) * map.turnFrames;
  return map.frames + ((map.musicEnd - r) / DISC.leadOutPitch) * map.turnFrames;
}

/** Wraps an angle into [−π, π). */
export const wrapPi = (a: number) => a - 2 * Math.PI * Math.floor(a / (2 * Math.PI) + 0.5);

/**
 * Where the needle lands when dropped at `radius` on a record turned to `theta`: the groove turn under the
 * needle at that radius, at the point of it the record's angle brings there. Same radius and same angle
 * give the same position, every time.
 */
export function dropPosition(map: GrooveMap, radius: number, theta: number): number {
  const t0 = timeAtRadius(map, radius);
  const t = t0 + (map.turnFrames * wrapPi(theta - (2 * Math.PI * t0) / map.turnFrames)) / (2 * Math.PI);
  return Math.max(-map.leadInFrames, t);
}

/** The record angle that goes with groove position t, given the turn offset phi0 fixed at the drop. */
export const angleAt = (map: GrooveMap, phi0: number, t: number) => phi0 + (2 * Math.PI * t) / map.turnFrames;
