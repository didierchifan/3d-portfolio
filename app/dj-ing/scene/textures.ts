/**
 * Everything printed or brushed on the booth, drawn on canvases at load: the MK7's legends, the button
 * faces, the power knob's ring, the slipmat's felt, a record's label, and its grooves. Nothing is
 * downloaded. Brand marks are left out: they go in the slots of brand.ts, which the user fills.
 */

import * as THREE from "three";
import { DISC, type GrooveMap, timeAtRadius } from "../engine/groove.ts";
import type { PeaksData } from "../engine/peaks.ts";
import type { VinylRecord } from "../engine/types.ts";
import type { Finish } from "./brand.ts";
import { FADER_MARKS, MK7 } from "./mk7.ts";
import { STROBE_ROWS } from "./strobe.ts";

/** The face the MK7's legends are printed in: a plain grotesque, like the real thing. */
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  return [c, ctx];
}

function colorTexture(c: HTMLCanvasElement, anisotropy = 8): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/** A seeded generator, so the felt and the grain are the same on every visit. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type FinishLook = { body: string; ink: string; metalness: number; roughness: number };

export const FINISHES: Record<Finish, FinishLook> = {
  black: { body: "#1a1a1c", ink: "#c9c8c4", metalness: 0.35, roughness: 0.55 },
  silver: { body: "#a9a9a6", ink: "#1d1d1d", metalness: 0.85, roughness: 0.38 },
};

/** Pixels per mm of the top plate. */
const PLATE_PPM = 4;

/**
 * The top plate, 453 × 353 mm: the finish and every legend printed on it. Canvas y runs towards the DJ,
 * like the deck's z. `brandPlate` is drawn where the maker's name sits, if the user supplied one.
 */
export function plateTexture(finish: Finish, brandPlate: HTMLImageElement | null = null): THREE.CanvasTexture {
  const look = FINISHES[finish];
  const [c, ctx] = canvas(MK7.width * PLATE_PPM, MK7.depth * PLATE_PPM);
  ctx.fillStyle = look.body;
  ctx.fillRect(0, 0, c.width, c.height);

  // a fine grain, so the plate reads as a finished surface and not as flat colour
  const rand = random(7);
  const image = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (rand() - 0.5) * 7;
    image.data[i] += n;
    image.data[i + 1] += n;
    image.data[i + 2] += n;
  }
  ctx.putImageData(image, 0, 0);

  ctx.scale(PLATE_PPM, PLATE_PPM);
  ctx.translate(MK7.width / 2, MK7.depth / 2);
  ctx.fillStyle = look.ink;
  ctx.strokeStyle = look.ink;
  ctx.textBaseline = "middle";
  const text = (s: string, x: number, z: number, size: number, align: CanvasTextAlign = "left", weight = 400) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.fillText(s, x, z);
  };

  // strobe legend under the power knob: the rows, top to bottom, inner row first; the big dot is 0
  STROBE_ROWS.forEach((row, i) => {
    const z = 114.4 + i * 2.6;
    ctx.beginPath();
    ctx.arc(-188.4, z, row.label === "0" ? 0.75 : 0.42, 0, Math.PI * 2);
    ctx.fill();
    text(row.label, row.label === "0" ? -186.3 : -186.6, z, 2.1);
  });
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.moveTo(-178.6, 114.4);
  ctx.lineTo(-177.4, 114.4);
  ctx.lineTo(-177.4, 122.2);
  ctx.lineTo(-178.6, 122.2);
  ctx.stroke();
  text("%", -176.6, 118.3, 2.1);

  // the pitch fader's scale: −8 away from you, +8 towards you; ticks are small squares
  const { fader } = MK7;
  for (const mark of FADER_MARKS) {
    const z = fader.zero + (mark / 8) * fader.travel;
    ctx.fillRect(179.6, z - 0.6, 1.2, 1.2);
    const label = Math.abs(mark) === 8 ? `${mark < 0 ? "−" : "+"}8` : String(Math.abs(mark));
    text(label, 178.4, z + 0.05, 2.1, "right");
  }
  text("PITCH ADJ", fader.x, 137.2, 2, "center");

  // the line from the 0 LED to RESET, and its label
  ctx.lineWidth = 0.32;
  ctx.beginPath();
  ctx.moveTo(MK7.centerLed.x - 3, MK7.centerLed.z);
  ctx.lineTo(MK7.reset.x, MK7.centerLed.z);
  ctx.lineTo(MK7.reset.x, MK7.reset.z - MK7.reset.radius - 1.6);
  ctx.stroke();
  text("RESET", MK7.reset.x, MK7.reset.z + MK7.reset.radius + 3.6, 1.9, "center");

  // the model line; the maker's name goes in the brand slot
  text("DIRECT DRIVE TURNTABLE SYSTEM", MK7.model.x, MK7.model.z, 1.75);
  text("SL-1200MK7", MK7.model.x + 61.5, MK7.model.z, 2.3);
  if (brandPlate) {
    const h = 7.5;
    const w = (brandPlate.width / brandPlate.height) * h;
    ctx.drawImage(brandPlate, MK7.model.x, MK7.model.z - 13.5, w, h);
  }

  return colorTexture(c, 16);
}

/** A button's face: its legend, centred (or as given), on the button's own colour. */
export function faceTexture(label: string, wMm: number, dMm: number, options: { size?: number; x?: number; color?: string; ink?: string } = {}): THREE.CanvasTexture {
  const ppm = 12;
  const [c, ctx] = canvas(Math.round(wMm * ppm), Math.round(dMm * ppm));
  ctx.fillStyle = options.color ?? "#232325";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.scale(ppm, ppm);
  ctx.fillStyle = options.ink ?? "#d8d7d3";
  ctx.font = `400 ${options.size ?? 2.4}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, options.x ?? wMm / 2, dMm / 2 + 0.1);
  return colorTexture(c);
}

/** The ring around the power knob: OFF, ON and the arrow between them. */
export function powerRingTexture(): THREE.CanvasTexture {
  const size = 512;
  const [c, ctx] = canvas(size, size);
  const k = size / (2 * MK7.power.radius);
  ctx.translate(size / 2, size / 2);
  ctx.scale(k, k);
  // knurled edge
  ctx.fillStyle = "#1b1b1d";
  ctx.beginPath();
  ctx.arc(0, 0, MK7.power.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#2c2c2f";
  ctx.lineWidth = 0.32;
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (MK7.power.radius - 1.6), Math.sin(a) * (MK7.power.radius - 1.6));
    ctx.lineTo(Math.cos(a) * MK7.power.radius, Math.sin(a) * MK7.power.radius);
    ctx.stroke();
  }
  ctx.fillStyle = "#d8d7d3";
  ctx.font = `500 2.2px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const along = (s: string, angle: number) => {
    ctx.save();
    ctx.rotate(angle);
    ctx.translate(MK7.power.radius - 3.1, 0);
    ctx.rotate(Math.PI / 2);
    ctx.fillText(s, 0, 0);
    ctx.restore();
  };
  along("OFF", -1.25);
  along("ON", 0.55);
  ctx.strokeStyle = "#d8d7d3";
  ctx.lineWidth = 0.28;
  ctx.beginPath();
  ctx.arc(0, 0, MK7.power.radius - 3.1, -0.95, 0.3);
  ctx.stroke();
  const tip = 0.3;
  const r = MK7.power.radius - 3.1;
  ctx.beginPath();
  ctx.moveTo(Math.cos(tip) * r, Math.sin(tip) * r);
  ctx.lineTo(Math.cos(tip - 0.12) * (r + 0.8), Math.sin(tip - 0.12) * (r + 0.8));
  ctx.lineTo(Math.cos(tip - 0.12) * (r - 0.8), Math.sin(tip - 0.12) * (r - 0.8));
  ctx.closePath();
  ctx.fillStyle = "#d8d7d3";
  ctx.fill();
  return colorTexture(c);
}

/** Brushed aluminium, turned in circles: the knob caps and the reset button. */
export function turnedMetalTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = canvas(size, size);
  const rand = random(11);
  ctx.fillStyle = "#b8b8b6";
  ctx.fillRect(0, 0, size, size);
  for (let r = 1; r < size * 0.72; r += 0.7) {
    const g = 150 + rand() * 80;
    ctx.strokeStyle = `rgba(${g},${g},${g},0.5)`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  return colorTexture(c);
}

/** The anti-skating dial's face. */
export function dialTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = canvas(size, size);
  ctx.fillStyle = "#151517";
  ctx.fillRect(0, 0, size, size);
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = "#cfcfcc";
  ctx.strokeStyle = "#cfcfcc";
  ctx.font = `500 22px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i <= 30; i++) {
    const a = -Math.PI * 0.95 + (i / 30) * Math.PI * 1.5;
    const long = i % 10 === 0;
    ctx.lineWidth = long ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 112, Math.sin(a) * 112);
    ctx.lineTo(Math.cos(a) * (long ? 96 : 103), Math.sin(a) * (long ? 96 : 103));
    ctx.stroke();
    if (long) ctx.fillText(String(i / 10), Math.cos(a) * 80, Math.sin(a) * 80);
  }
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(0, -60);
  ctx.stroke();
  return colorTexture(c);
}

/** The slipmat: black felt, its fibres, and the thin printed ring near its edge. */
export function feltTexture(): THREE.CanvasTexture {
  const size = 1024;
  const [c, ctx] = canvas(size, size);
  const rand = random(3);
  ctx.fillStyle = "#18181a";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 60000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * Math.PI;
    const l = 2 + rand() * 6;
    const g = rand() < 0.5 ? 40 + rand() * 30 : 8 + rand() * 10;
    ctx.strokeStyle = `rgba(${g},${g},${g + 2},${0.25 + rand() * 0.3})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  // the printed ring, as on the stock mat
  const k = size / 2 / MK7.slipmat.radius;
  ctx.strokeStyle = "rgba(120,120,124,0.55)";
  ctx.lineWidth = 1.1 * k;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 144 * k, 0, Math.PI * 2);
  ctx.stroke();
  return colorTexture(c);
}

/**
 * The record's grooves as a sheen map: for every radius, how loud the groove there is (from the
 * record's own peaks, through the groove map), so breakdowns show as bands, as on a real record.
 * R: loudness, G: groove density (1 music and lead-in, 0.25 run-out spiral, 0 smooth). Radius runs from
 * the label (u = 0) to the edge (u = 1).
 */
export const GROOVE_TEXELS = 1024;

export function grooveTexture(map: GrooveMap | null, peaks: PeaksData | null): THREE.DataTexture {
  const data = new Uint8Array(GROOVE_TEXELS * 4);
  for (let i = 0; i < GROOVE_TEXELS; i++) {
    const r = DISC.label + ((i + 0.5) / GROOVE_TEXELS) * (DISC.edge - DISC.label);
    let loud = 0;
    let density = 0;
    if (r > DISC.leadIn) density = 0;
    else if (r < DISC.locked) density = 0;
    else if (!map || !peaks) density = r > 62 ? 1 : 0.25;
    else if (r > DISC.musicStart) density = 1;
    else if (r >= map.musicEnd) {
      density = 1;
      const t = timeAtRadius(map, r);
      const column = Math.min(peaks.columns - 1, Math.max(0, Math.floor(t / peaks.windowFrames)));
      const [low, mid, high] = peaks.bands;
      loud = Math.max(low[column], mid[column], high[column]) / 255;
    } else density = 0.25;
    data[i * 4] = Math.round(loud * 255);
    data[i * 4 + 1] = Math.round(density * 255);
    data[i * 4 + 2] = 0;
    data[i * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, GROOVE_TEXELS, 1, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Concentric anisotropy: in every texel, the direction along the groove (tangent space of a flat disc
 * with planar UVs), so highlights stretch across the record the way they do on vinyl.
 */
export function grooveDirectionTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const phi = Math.atan2(v, u);
      const i = (y * size + x) * 4;
      data[i] = Math.round(((-Math.sin(phi) + 1) / 2) * 255);
      data[i + 1] = Math.round(((Math.cos(phi) + 1) / 2) * 255);
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const luminance = (hex: string) => {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * A record's label, 100 mm across: its colour, title, artist and speed, and a strip of tape the way DJs
 * mark the first beat, so its turning shows. `size` in pixels: the crate's sleeves use a smaller one.
 */
export function labelTexture(record: VinylRecord, size = 512): THREE.CanvasTexture {
  const [c, ctx] = canvas(size, size);
  const k = size / (2 * DISC.label);
  ctx.translate(size / 2, size / 2);
  ctx.scale(k, k);
  ctx.fillStyle = record.labelColor;
  ctx.beginPath();
  ctx.arc(0, 0, DISC.label, 0, Math.PI * 2);
  ctx.fill();
  const ink = luminance(record.labelColor) > 0.3 ? "#141414" : "#f2f1ee";
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.arc(0, 0, DISC.label - 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fit = (s: string, size: number, weight: number, z: number, room: number) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const w = ctx.measureText(s).width;
    if (w > room) ctx.font = `${weight} ${(size * room) / w}px ${FONT}`;
    ctx.fillText(s, 0, z);
  };
  fit(record.title.toUpperCase(), 7.5, 700, -22, 66);
  fit(record.artist, 4.2, 400, -14, 60);
  fit(`${record.rpm === 33 ? "33⅓" : "45"} RPM`, 3.6, 500, 22, 40);
  fit("SIDE A", 3, 500, 29, 40);
  // the spindle hole's rim
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
  ctx.fill();
  // tape on the first beat
  ctx.fillStyle = "rgba(248,247,242,0.95)";
  ctx.save();
  ctx.translate(31, 0);
  ctx.rotate(0.03);
  ctx.fillRect(-9, -2.6, 18, 5.2);
  ctx.restore();
  return colorTexture(c);
}

/**
 * Birch plywood's face: pale, with a soft, wide grain along u. Repeats, so a wall of any size can use
 * it with its own repeat.
 */
export function birchTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(1024, 256);
  ctx.fillStyle = "#cdb48e";
  ctx.fillRect(0, 0, 1024, 256);
  const rand = random(31);
  for (let i = 0; i < 70; i++) {
    const y = rand() * 256;
    ctx.strokeStyle = rand() < 0.55 ? `rgba(150,112,70,${0.08 + rand() * 0.16})` : `rgba(240,220,186,${0.1 + rand() * 0.14})`;
    ctx.lineWidth = 1 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 1024; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.006 + i * 1.7) * 3 + (rand() - 0.5));
    ctx.stroke();
  }
  // the odd darker knot of birch veneer
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = `rgba(120,84,50,${0.12 + rand() * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(rand() * 1024, rand() * 256, 4 + rand() * 6, 1.5 + rand() * 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = colorTexture(c, 4);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Plywood's cut edge: its layers, light and dark, banded across v. */
export function plyEdgeTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(16, 128);
  const layers = 9;
  for (let i = 0; i < layers; i++) {
    ctx.fillStyle = i % 2 ? "#a8875c" : "#d9c29c";
    ctx.fillRect(0, (i * 128) / layers, 16, 128 / layers + 1);
  }
  const texture = colorTexture(c, 4);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
