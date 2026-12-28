/**
 * Draws the CDJ-style display onto a 2D canvas, in device pixels: a zoomed waveform per deck scrolling past
 * a shared playhead, its three bands overlaid (low blue, mid amber, high white, as DJ software draws
 * them), every beat marked and each downbeat stronger; and a whole-track overview per deck, rendered once
 * per record, with the part already played dimmed. Nothing here allocates per frame.
 */

import type { PeaksData } from "../engine/peaks";
import { type BeatMark, type Grid, type Lens, beatsIn, peakOver, secAt, xAt } from "./wave";

export const BAND_COLORS = ["#4d7cff", "#e8a33d", "#f2f2f4"] as const;

export type Area = { x: number; y: number; w: number; h: number };

export type ZoomedDeck = {
  peaks: PeaksData;
  grid: Grid;
  durationSec: number;
  /** Track seconds under the playhead. */
  now: number;
  /** How much track one real second shows (the deck's speed). */
  speed: number;
  /** The needle is up: what it would land on, faded. */
  dim: boolean;
};

const beats: BeatMark[] = [];
let amp = new Float32Array(2048);

/** One deck's zoomed waveform in `area`, `secondsAcross` real seconds wide, the playhead in the middle. */
export function drawZoomed(ctx: CanvasRenderingContext2D, area: Area, deck: ZoomedDeck, secondsAcross: number, dpr: number): void {
  const { x, y, w, h } = area;
  const lens: Lens = { center: x + w / 2, pxPerSecond: w / secondsAcross, speed: deck.speed, now: deck.now };
  const mid = y + h / 2;
  // the loudest peak stops short of the row's edges, where the beat notches sit
  const half = (h / 2) * 0.84;
  const perSecond = deck.peaks.sampleRate / deck.peaks.windowFrames;
  const step = Math.max(1, Math.round(dpr));
  const n = Math.ceil(w / step) + 1;
  if (amp.length < n) amp = new Float32Array(n * 2);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.globalAlpha = deck.dim ? 0.38 : 1;
  for (let b = 0; b < 3; b++) {
    const band = deck.peaks.bands[b];
    for (let i = 0; i < n; i++) {
      const px = x + i * step;
      amp[i] = peakOver(band, secAt(lens, px) * perSecond, secAt(lens, px + step) * perSecond) / 255;
    }
    ctx.beginPath();
    ctx.moveTo(x, mid);
    for (let i = 0; i < n; i++) ctx.lineTo(x + i * step, mid - amp[i] * half);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(x + i * step, mid + amp[i] * half);
    ctx.closePath();
    ctx.fillStyle = BAND_COLORS[b];
    ctx.fill();
  }

  // the beatgrid over it: each beat a thin line with a tick at both edges, each downbeat strong and notched
  const from = Math.max(0, secAt(lens, x));
  const to = Math.min(deck.durationSec, secAt(lens, x + w));
  if (to > from) beatsIn(deck.grid, from, to, beats);
  else beats.length = 0;
  for (const beat of beats) {
    const bx = Math.round(xAt(lens, beat.sec));
    if (beat.downbeat) {
      ctx.fillStyle = "rgba(245, 245, 247, 0.92)";
      ctx.fillRect(bx - dpr, y, 2 * dpr, h);
      ctx.beginPath();
      ctx.moveTo(bx - 4 * dpr, y);
      ctx.lineTo(bx + 4 * dpr, y);
      ctx.lineTo(bx, y + 5 * dpr);
      ctx.moveTo(bx - 4 * dpr, y + h);
      ctx.lineTo(bx + 4 * dpr, y + h);
      ctx.lineTo(bx, y + h - 5 * dpr);
      ctx.fill();
    } else {
      const lw = Math.max(1, Math.round(dpr));
      const tick = Math.round(5 * dpr);
      ctx.fillStyle = "rgba(245, 245, 247, 0.38)";
      ctx.fillRect(bx - Math.floor(dpr / 2), y, lw, h);
      ctx.fillStyle = "rgba(245, 245, 247, 0.9)";
      ctx.fillRect(bx - Math.floor(dpr / 2), y, lw, tick);
      ctx.fillRect(bx - Math.floor(dpr / 2), y + h - tick, lw, tick);
    }
  }
  ctx.restore();
}

/** An empty row: a faint centre line where a record would be. */
export function drawEmpty(ctx: CanvasRenderingContext2D, area: Area, dpr: number): void {
  ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
  ctx.fillRect(area.x, Math.round(area.y + area.h / 2), area.w, Math.max(1, Math.round(dpr)));
}

/** The playhead both zoomed rows share, from the top of one to the bottom of the other. */
export function drawPlayhead(ctx: CanvasRenderingContext2D, x: number, top: number, bottom: number, dpr: number): void {
  const px = Math.round(x);
  ctx.fillStyle = "#f5f5f7";
  ctx.fillRect(px - dpr, top, 2 * dpr, bottom - top);
  ctx.beginPath();
  ctx.moveTo(px - 5 * dpr, top - 4 * dpr);
  ctx.lineTo(px + 5 * dpr, top - 4 * dpr);
  ctx.lineTo(px, top + 2 * dpr);
  ctx.moveTo(px - 5 * dpr, bottom + 4 * dpr);
  ctx.lineTo(px + 5 * dpr, bottom + 4 * dpr);
  ctx.lineTo(px, bottom - 2 * dpr);
  ctx.fill();
}

/** A whole track's waveform, w × h device pixels, drawn once per record and size. */
export function renderOverview(peaks: PeaksData, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const mid = canvas.height / 2;
  const perPx = peaks.columns / canvas.width;
  for (let b = 0; b < 3; b++) {
    const band = peaks.bands[b];
    ctx.beginPath();
    for (let px = 0; px < canvas.width; px++) {
      const v = (peakOver(band, px * perPx, (px + 1) * perPx - 1e-6) / 255) * (mid - 0.5);
      if (v > 0.25) ctx.rect(px, mid - v, 1, 2 * v);
    }
    ctx.fillStyle = BAND_COLORS[b];
    ctx.fill();
  }
  return canvas;
}

/**
 * An overview in `area`: the part played dimmed, a marker where the needle is, and, while the needle is
 * up over the record, a fainter one where it would land.
 */
export function drawOverview(
  ctx: CanvasRenderingContext2D,
  area: Area,
  image: CanvasImageSource,
  progress: number,
  hover: number | null,
  dpr: number
): void {
  const { x, y, w, h } = area;
  ctx.drawImage(image, x, y, w, h);
  const at = x + Math.min(1, Math.max(0, progress)) * w;
  ctx.fillStyle = "rgba(13, 13, 14, 0.62)";
  ctx.fillRect(x, y, at - x, h);
  if (hover !== null) {
    ctx.fillStyle = "rgba(245, 245, 247, 0.45)";
    ctx.fillRect(Math.round(x + Math.min(1, Math.max(0, hover)) * w) - Math.floor(dpr / 2), y, Math.max(1, Math.round(dpr)), h);
  }
  ctx.fillStyle = "#f5f5f7";
  ctx.fillRect(Math.round(at) - dpr, y - dpr, 2 * dpr, h + 2 * dpr);
}
