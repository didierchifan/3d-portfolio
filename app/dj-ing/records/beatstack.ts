/**
 * The beat stack: one row per beat of the grid, each row the ±window around where the grid says the beat
 * is. A right grid stacks the kicks into one vertical line on the centre; a wrong bpm slants it, a wrong
 * first downbeat shifts it. Pure, so the fit can be tested without a browser.
 */

import { BUTTERWORTH_Q, Biquad, highpass, lowpass } from "../engine/filters.ts";

export type Grid = { bpm: number; firstDownbeatSec: number };

export const WINDOW_SEC = 0.05;

/** Beat n's time in the track. */
export const beatTime = (grid: Grid, n: number) => grid.firstDownbeatSec + (n * 60) / grid.bpm;

/** How many whole beats fit, with their windows, in `duration` seconds. */
export function beatCount(grid: Grid, duration: number): number {
  return Math.max(0, Math.floor(((duration - WINDOW_SEC - grid.firstDownbeatSec) * grid.bpm) / 60) + 1);
}

/** Peak |x| per pixel column of each beat's window, rows normalised to their own loudest column. */
export function stackImage(mono: Float32Array, sampleRate: number, grid: Grid, columns: number): { rows: Float32Array[]; peaks: Float32Array } {
  const count = beatCount(grid, mono.length / sampleRate);
  const rows: Float32Array[] = [];
  const peaks = new Float32Array(count);
  const span = 2 * WINDOW_SEC * sampleRate;
  for (let n = 0; n < count; n++) {
    const row = new Float32Array(columns);
    const start = (beatTime(grid, n) - WINDOW_SEC) * sampleRate;
    let peak = 0;
    for (let c = 0; c < columns; c++) {
      const a = Math.max(0, Math.floor(start + (c / columns) * span));
      const b = Math.min(mono.length, Math.max(a + 1, Math.floor(start + ((c + 1) / columns) * span)));
      let m = 0;
      for (let i = a; i < b; i++) {
        const v = Math.abs(mono[i]);
        if (v > m) m = v;
      }
      row[c] = m;
      if (m > peak) peak = m;
    }
    if (peak > 0) for (let c = 0; c < columns; c++) row[c] /= peak;
    rows.push(row);
    peaks[n] = peak;
  }
  return { rows, peaks };
}

/**
 * The kick's attack band, zero-phase: 80–300 Hz Butterworth run forwards then backwards (4th order each
 * side, no delay). The punch of a kick lives here; a bassline's fundamentals (40–60 Hz) are 13–23 dB down.
 */
function attackBand(x: Float32Array, sampleRate: number): Float32Array {
  const y = new Float32Array(x);
  const run = (backwards: boolean) => {
    const hp = new Biquad(highpass(80, BUTTERWORTH_Q, sampleRate));
    const lp = new Biquad(lowpass(300, BUTTERWORTH_Q, sampleRate));
    if (backwards) for (let i = y.length - 1; i >= 0; i--) y[i] = lp.process(hp.process(y[i]));
    else for (let i = 0; i < y.length; i++) y[i] = lp.process(hp.process(y[i]));
  };
  run(false);
  run(true);
  return y;
}

export type Fit = {
  /** Downbeats whose kick matched the average kick well enough to measure, of all downbeats. */
  used: number;
  total: number;
  /** Where the kick starts relative to the grid at beat 0, and how that grows per beat, seconds. */
  offset: number;
  slope: number;
  /** Scatter of the measured beats around the fitted line, ms. */
  rmsMs: number;
  suggested: Grid;
};

/** How far either side of a grid line a kick is looked for. */
const REACH_SEC = 0.025;

/**
 * Where a track's kicks really are, against the grid. Only downbeats are measured: the one of a bar
 * has a kick in nearly all dance music, broken beats included, while beats 2 to 4 may hold a snare or
 * nothing (electro), and averaging a snare in with the kicks moves the measured start. Thresholding each
 * beat fails on real music (a bassline or the last kick's tail keeps the low end up), so:
 *
 * 1. Every downbeat's attack band (zero-phase, 80–300 Hz) is cross-correlated with the average downbeat.
 *    That gives each one's offset from the others, to a fraction of a sample, whatever sits under it.
 * 2. The average of the aligned downbeats is clean enough to read the kick's start off: the first moment
 *    it rises a quarter of the way from the level just before it to its peak.
 * 3. A line through the offsets: its slope corrects the bpm, its value at beat 0 the first downbeat.
 *
 * Downbeats that don't look like the average kick (breakdowns) are left out, and so are outliers past
 * 3 ms. Whether the one of the bar is on the right beat is for the ear: the click is higher on it.
 */
export function fitGrid(mono: Float32Array, sampleRate: number, grid: Grid): Fit | null {
  // A grid far enough off drifts past the ±25 ms looked at by the end of the track: fit again from the
  // suggestion until it stops moving, then say how the suggestion differs from the grid you have.
  const signals = prepare(mono, sampleRate);
  let current = grid;
  let last: Fit | null = null;
  for (let pass = 0; pass < 4; pass++) {
    const fit = fitOnce(signals, current);
    if (!fit) break;
    last = fit;
    const moved =
      Math.abs(fit.suggested.bpm - current.bpm) > 1e-4 || Math.abs(fit.suggested.firstDownbeatSec - current.firstDownbeatSec) > 2e-5;
    current = fit.suggested;
    if (!moved) break;
  }
  if (!last) return null;
  return {
    ...last,
    offset: current.firstDownbeatSec - grid.firstDownbeatSec,
    slope: 60 / current.bpm - 60 / grid.bpm,
    suggested: current,
  };
}

type Signals = { sampleRate: number; duration: number; low: Float32Array; small: Float32Array; rate: number };

/**
 * What the fit works on, the same for any grid: the attack band at full rate, and its envelope at about
 * 5.5 kHz (the peak of each block, held for 12 ms). Held that long, what's left of a bassline is a smooth
 * level whatever its phase, and a kick is a sharp step up out of it, so the bass can't pull the alignment.
 */
function prepare(mono: Float32Array, sampleRate: number): Signals {
  const low = attackBand(mono, sampleRate);
  const step = Math.max(1, Math.round(sampleRate / 5500));
  const rate = sampleRate / step;
  const blocks = new Float32Array(Math.floor(low.length / step));
  for (let i = 0; i < blocks.length; i++) {
    let m = 0;
    for (let j = i * step; j < (i + 1) * step; j++) m = Math.max(m, Math.abs(low[j]));
    blocks[i] = m;
  }
  const held = Math.round(0.012 * rate);
  const small = new Float32Array(blocks.length);
  for (let i = 0; i < small.length; i++) {
    let m = 0;
    for (let j = Math.max(0, i - held); j <= i; j++) m = Math.max(m, blocks[j]);
    small[i] = m;
  }
  return { sampleRate, duration: mono.length / sampleRate, low, small, rate };
}

function fitOnce({ sampleRate, duration, low, small, rate }: Signals, grid: Grid): Fit | null {
  const count = beatCount(grid, duration);
  const downbeats = Math.ceil(count / 4);
  if (downbeats < 8) return null;
  // 1. each downbeat's offset from the average downbeat, on the envelope
  const half = Math.round(WINDOW_SEC * rate);
  const reach = Math.round(REACH_SEC * rate);
  const length = 2 * half;

  type Beat = { n: number; centre: number; peak: number; shift: number; score: number };
  const beats: Beat[] = [];
  for (let n = 0; n < count; n += 4) {
    const centre = Math.round(beatTime(grid, n) * rate);
    if (centre - half - reach < 0 || centre + half + reach > small.length) continue;
    let peak = 0;
    for (let i = centre - half; i < centre + half; i++) peak = Math.max(peak, Math.abs(small[i]));
    beats.push({ n, centre, peak, shift: 0, score: 0 });
  }
  if (beats.length < 8) return null;
  const peaks = beats.map((b) => b.peak).sort((a, b) => a - b);
  const loud = peaks[Math.floor(peaks.length * 0.75)];
  let pool = beats.filter((b) => b.peak >= 0.35 * loud);
  if (pool.length < 8) return null;

  // The kick's attack is what places it; what follows (its tail beating against the bass) differs from
  // beat to beat. So only the stretch around the average beat's steepest rise is compared.
  const template = new Float32Array(length);
  let region = [0, length];
  const average = (members: Beat[]) => {
    template.fill(0);
    for (const b of members) {
      const from = b.centre - half + Math.round(b.shift);
      for (let i = 0; i < length; i++) template[i] += small[from + i];
    }
    for (let i = 0; i < length; i++) template[i] /= members.length;
    const lag = Math.max(1, Math.round(0.001 * rate));
    let rise = lag;
    for (let i = lag; i < length; i++) if (template[i] - template[i - lag] > template[rise] - template[rise - lag]) rise = i;
    region = [Math.max(0, rise - Math.round(0.015 * rate)), Math.min(length, rise + Math.round(0.008 * rate))];
    let mean = 0;
    for (let i = region[0]; i < region[1]; i++) mean += template[i];
    mean /= region[1] - region[0];
    // zero mean: the correlation ignores the level a window sits at (the bassline), only its shape counts
    for (let i = region[0]; i < region[1]; i++) template[i] -= mean;
  };
  const align = (b: Beat) => {
    const [r0, r1] = region;
    let energyT = 0;
    for (let i = r0; i < r1; i++) energyT += template[i] * template[i];
    const corr = new Float64Array(2 * reach + 1);
    let best = 0;
    for (let lag = -reach; lag <= reach; lag++) {
      const from = b.centre - half + lag;
      let sum = 0;
      for (let i = r0; i < r1; i++) sum += small[from + i] * template[i];
      corr[lag + reach] = sum;
      if (sum > corr[best]) best = lag + reach;
    }
    // sub-sample peak by a parabola through the best lag and its neighbours
    let fraction = 0;
    if (best > 0 && best < corr.length - 1) {
      const [a, b0, c] = [corr[best - 1], corr[best], corr[best + 1]];
      const curve = a - 2 * b0 + c;
      if (curve < 0) fraction = (0.5 * (a - c)) / curve;
    }
    b.shift = best - reach + fraction;
    const from = b.centre - half + best - reach;
    let meanW = 0;
    for (let i = r0; i < r1; i++) meanW += small[from + i];
    meanW /= r1 - r0;
    let energyW = 0;
    for (let i = r0; i < r1; i++) energyW += (small[from + i] - meanW) ** 2;
    b.score = corr[best] / Math.sqrt(energyT * energyW || 1);
  };

  average(pool);
  for (let pass = 0; pass < 3; pass++) {
    for (const b of pool) align(b);
    const matched = pool.filter((b) => b.score >= 0.6);
    if (matched.length < 8) return null;
    average(matched);
    if (pass === 2) pool = matched;
  }

  // 2. the kick's start on the full-rate average of the aligned beats
  const halfF = Math.round(WINDOW_SEC * sampleRate);
  const avg = new Float32Array(2 * halfF);
  for (const b of pool) {
    const centre = Math.round(beatTime(grid, b.n) * sampleRate + (b.shift / rate) * sampleRate);
    for (let i = 0; i < avg.length; i++) avg[i] += low[centre - halfF + i] ?? 0;
  }
  // |avg| held over 4 ms, so the dips between the kick's cycles don't count as quiet
  const hold = Math.round(0.004 * sampleRate);
  const env = new Float32Array(avg.length);
  for (let i = 0; i < avg.length; i++) {
    let m = 0;
    for (let j = Math.max(0, i - hold); j <= i; j++) m = Math.max(m, Math.abs(avg[j]));
    env[i] = m;
  }
  const search = Math.round(REACH_SEC * sampleRate);
  let top = halfF - search;
  for (let i = halfF - search; i < halfF + search; i++) if (env[i] > env[top]) top = i;
  const before = env.slice(Math.max(0, top - Math.round(0.045 * sampleRate)), Math.max(1, top - Math.round(0.015 * sampleRate))).sort();
  const floor = before[Math.floor(before.length / 2)] ?? 0;
  const threshold = floor + 0.25 * (env[top] - floor);
  let onset = top;
  while (onset > 0 && env[onset - 1] >= threshold) onset--;
  const kick = (onset - halfF) / sampleRate;

  // 3. the line
  type Point = { n: number; error: number };
  let points: Point[] = pool.map((b) => ({ n: b.n, error: b.shift / rate + kick }));
  const line = (pts: Point[]) => {
    const m = pts.length;
    let sn = 0, se = 0, snn = 0, sne = 0;
    for (const p of pts) {
      sn += p.n;
      se += p.error;
      snn += p.n * p.n;
      sne += p.n * p.error;
    }
    const det = m * snn - sn * sn;
    const slope = det === 0 ? 0 : (m * sne - sn * se) / det;
    return { slope, offset: (se - slope * sn) / m };
  };
  let fit = line(points);
  for (let pass = 0; pass < 2; pass++) {
    const next = points.filter((p) => Math.abs(p.error - (fit.offset + fit.slope * p.n)) <= 0.003);
    if (next.length < 8) break;
    points = next;
    fit = line(points);
  }
  let sq = 0;
  for (const p of points) sq += (p.error - (fit.offset + fit.slope * p.n)) ** 2;
  return {
    used: points.length,
    total: downbeats,
    offset: fit.offset,
    slope: fit.slope,
    rmsMs: Math.sqrt(sq / points.length) * 1000,
    suggested: {
      bpm: Math.round((60 / (60 / grid.bpm + fit.slope)) * 10000) / 10000,
      firstDownbeatSec: Math.round((grid.firstDownbeatSec + fit.offset) * 100000) / 100000,
    },
  };
}
