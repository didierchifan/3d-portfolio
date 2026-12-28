/**
 * The WARM4's faceplate as printed on the user's mixer: black brushed aluminium, white legends, the dots
 * round every pot, the meter scales, the isolator's crossover curves and the section lines, all placed from
 * warm4.ts. And the beech of its cheeks. Drawn on canvases at load; nothing is downloaded. The two brand
 * marks along the top are not drawn: they are slots in brand.ts.
 */

import * as THREE from "three";
import { CHANNELS, CHANNEL_METER_DB, MAIN_METER_DB } from "../engine/mixer-controls.ts";
import {
  BUTTON,
  BUTTONS,
  CH_X,
  DOTS,
  ISO,
  KNOB,
  KNOBS,
  LINES,
  LED,
  METERS,
  OUT_X,
  ROW,
  SUB_BOX,
  SUB_LEDS,
  SWITCHES,
  WARM4,
  ledZ,
} from "./warm4.ts";

/** Pixels per mm: small print (1.6 mm capitals) stays sharp in the mixer's close-up. */
const PPM = 5;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const INK = "#e9e9e5";
const HALF_W = WARM4.panel.width / 2;
const HALF_D = WARM4.depth / 2;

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

/** The faceplate, 320 × 372 mm, canvas y towards the DJ like the mixer's z. */
export function panelTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = WARM4.panel.width * PPM;
  c.height = WARM4.depth * PPM;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  const X = (x: number) => (x + HALF_W) * PPM;
  const Z = (z: number) => (z + HALF_D) * PPM;

  // brushed black aluminium: fine horizontal grain
  ctx.fillStyle = "#1b1c1e";
  ctx.fillRect(0, 0, c.width, c.height);
  const rand = random(4);
  for (let y = 0; y < c.height; y += 1) {
    const g = 20 + rand() * 26;
    ctx.fillStyle = `rgba(${g},${g},${g + 2},${0.35 + rand() * 0.4})`;
    const x0 = rand() * c.width * 0.6;
    ctx.fillRect(x0, y, c.width * (0.3 + rand() * 0.7), 1);
  }

  const text = (s: string, x: number, z: number, em: number, align: CanvasTextAlign = "center", rotate = 0, weight = 700) => {
    ctx.save();
    ctx.translate(X(x), Z(z));
    if (rotate) ctx.rotate(rotate);
    ctx.font = `${weight} ${em * PPM}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = INK;
    ctx.fillText(s, 0, 0);
    ctx.restore();
  };
  const line = (x0: number, z0: number, x1: number, z1: number, width = 0.32) => {
    ctx.strokeStyle = INK;
    ctx.lineWidth = width * PPM;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(X(x0), Z(z0));
    ctx.lineTo(X(x1), Z(z1));
    ctx.stroke();
  };
  const dot = (x: number, z: number, r: number, fill = INK) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(X(x), Z(z), r * PPM, 0, Math.PI * 2);
    ctx.fill();
  };
  const roundRect = (x0: number, z0: number, x1: number, z1: number, r: number, width = 0.3) => {
    ctx.strokeStyle = INK;
    ctx.lineWidth = width * PPM;
    ctx.beginPath();
    ctx.roundRect(X(x0), Z(z0), (x1 - x0) * PPM, (z1 - z0) * PPM, r * PPM);
    ctx.stroke();
  };
  const slot = (x: number, z0: number, z1: number, w: number) => {
    // a recessed window: dark, with a light lower lip
    ctx.fillStyle = "#0c0c0d";
    ctx.fillRect(X(x - w / 2), Z(z0), w * PPM, (z1 - z0) * PPM);
    ctx.strokeStyle = "rgba(200,200,196,0.55)";
    ctx.lineWidth = 0.22 * PPM;
    ctx.strokeRect(X(x - w / 2), Z(z0), w * PPM, (z1 - z0) * PPM);
  };

  // section lines and the subharmonic synth's box
  for (const [x0, z0, x1, z1] of LINES) line(x0, z0, x1, z1);
  roundRect(SUB_BOX.x0, SUB_BOX.z0, SUB_BOX.x1, SUB_BOX.z1, SUB_BOX.radius);

  // every pot: its dots, its name, its ends
  for (const k of KNOBS) {
    const { dots: R, dot: r } = KNOB[k.size];
    for (let i = 0; i < DOTS; i++) {
      const a = ((-150 + 30 * i) * Math.PI) / 180;
      dot(k.x + Math.sin(a) * R, k.z - Math.cos(a) * R, r);
    }
    const em = k.size === "l" ? 3.5 : 3.1;
    text(k.label, k.x, k.z + R * 0.866 + 3.6, em);
    if (k.ends) {
      const endEm = k.size === "l" ? 2.4 : 2.2;
      const ex = R * 0.5 + r + 0.7;
      text(k.ends[0], k.x - ex, k.z + R * 0.866 + 0.5, endEm, "right");
      text(k.ends[1], k.x + ex, k.z + R * 0.866 + 0.5, endEm, "left");
    }
    if (k.over) text(k.over, k.x, k.z - R - 2.2, 2.4);
  }

  // buttons' names, SUB in its little box
  for (const b of BUTTONS) {
    const em = 2.9;
    if (b.labelAt === "above") {
      text(b.label, b.x, b.z - BUTTON.collar / 2 - 2.4, em);
      continue;
    }
    const x = b.x + BUTTON.collar / 2 + 1.6;
    if (b.boxed) {
      ctx.font = `700 ${em * PPM}px ${FONT}`;
      const w = ctx.measureText(b.label).width / PPM + 2.2;
      roundRect(x - 0.4, b.z - 2.3, x - 0.4 + w, b.z + 2.3, 1.1, 0.3);
      text(b.label, x + 0.7, b.z + 0.15, em, "left");
    } else text(b.label, x, b.z + 0.15, em, "left");
  }

  // switches: their slots' names
  for (const s of SWITCHES) {
    const [along, across] = s.slot;
    if (s.id === "meter") {
      text("HOUSE", s.x - along / 2 - 1.2, s.z, 2.7, "right");
      text("BOOTH", s.x + along / 2 + 1.2, s.z, 2.7, "left");
      text("MIX", s.x, s.z - across / 2 - 2.4, 2.8);
    } else if (s.axis === "z") {
      text("PRE", s.x, s.z - along / 2 - 1.9, 2.4);
      text("POST", s.x, s.z + along / 2 + 1.9, 2.4);
    } else {
      text("PH", s.x - along / 2 - 1.2, s.z, 2.6, "right");
      if (s.values.length === 2) text("LINE", s.x + along / 2 + 1.2, s.z, 2.6, "left");
      else {
        text("MIC", s.x + along / 2 + 1.2, s.z, 2.6, "left");
        text("LINE", s.x, s.z + across / 2 + 2.2, 2.6);
      }
    }
  }

  // channel numbers, meters and their scales
  const ledTop = ledZ(LED.count - 1) - LED.size[1] / 2 - 1;
  const ledBottom = ledZ(0) + LED.size[1] / 2 + 1;
  const scaleText = (db: number) => (db > 0 ? `+${db}` : String(db));
  for (const n of CHANNELS) {
    text(String(n), CH_X[n], ROW.number, 5.2);
    const mx = METERS.channel(n).x;
    slot(mx, ledTop, ledBottom, 2.3);
    text("PFL", mx, ledTop - 2.6, 2.7);
    CHANNEL_METER_DB.forEach((db, i) => text(scaleText(db), mx - 6.3, ledZ(i), 2.05));
    text("dB", mx - 6.3, ledBottom + 2.4, 2.05);
  }
  for (const [x, side] of [
    [METERS.main.left, -1],
    [METERS.main.right, 1],
  ] as const) {
    slot(x, ledTop, ledBottom, 2.3);
    text(side < 0 ? "L" : "R", x, ledTop - 2.6, 2.8);
    MAIN_METER_DB.forEach((db, i) => text(scaleText(db), x + side * 5.6, ledZ(i), 2.05));
    text("dB", x + side * 5.6, ledBottom + 2.4, 2.05);
  }

  // the isolator: its name, the curves of its three bands, and where they cross
  text("ISOLATOR", ISO.mid + 1.3, 60.4, 3.3);
  const topZ = 68.9;
  const bottomZ = 108.7;
  const bands = [ISO.bass, ISO.mid, ISO.high];
  for (const x of bands) text("0dB", x, topZ, 2.4);
  ISO.crossovers.forEach((x, i) => text(i === 0 ? "300Hz" : "4000Hz", x, topZ, 2.4));
  const fall = (x0: number, x1: number) => {
    // from the plateau down to the floor: a rounded shoulder, then steep
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.32 * PPM;
    ctx.beginPath();
    ctx.moveTo(X(x0), Z(topZ));
    ctx.bezierCurveTo(X(x0 + (x1 - x0) * 0.55), Z(topZ), X(x1 - (x1 - x0) * 0.08), Z(topZ + (bottomZ - topZ) * 0.3), X(x1), Z(bottomZ));
    ctx.stroke();
  };
  for (const [i, xc] of ISO.crossovers.entries()) {
    const left = bands[i];
    const right = bands[i + 1];
    const labelHalf = i === 0 ? 5.4 : 6.6;
    line(left + 4.2, topZ, xc - labelHalf - 2.6, topZ);
    line(xc + labelHalf + 2.6, topZ, right - 4.2, topZ);
    fall(xc - labelHalf - 2.6, xc + 3.2);
    fall(xc + labelHalf + 2.6, xc - 3.2);
  }
  // the model name, up the isolator's left edge (plain type, not the maker's logo)
  text("WARM4", -140.1, 85.7, 15, "center", -Math.PI / 2, 600);

  // the master column: subharmonic synth and the outputs
  text("ANALOGUE SUBHARMONIC SYNTHESIZER", 74.1, 59.4, 2.35, "center", -Math.PI / 2);
  for (const led of SUB_LEDS) dot(led.x, led.z, 1.5, "#2a2a2b");
  const tri = { x: 102.9, z: 52.7, s: 4.2 };
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(X(tri.x), Z(tri.z - tri.s * 0.55));
  ctx.lineTo(X(tri.x + tri.s / 2), Z(tri.z + tri.s * 0.4));
  ctx.lineTo(X(tri.x - tri.s / 2), Z(tri.z + tri.s * 0.4));
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#1b1c1e";
  ctx.font = `800 ${2.8 * PPM}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("!", X(tri.x), Z(tri.z + 0.35));
  text("REC OUT", 132.4, -138.3, 2.9);
  text("L", 125, -156.6, 2.6);
  text("R", 139.8, -156.6, 2.6);
  text("ON", OUT_X - 0.6, -120.9, 2.6);

  // headphones, above the sockets
  const hx = X(132.4);
  const hz = Z(126.1);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.55 * PPM;
  ctx.beginPath();
  ctx.arc(hx, hz + 0.6 * PPM, 2.5 * PPM, Math.PI * 1.02, Math.PI * 1.98);
  ctx.stroke();
  ctx.fillStyle = INK;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(hx + side * 2.5 * PPM - 0.9 * PPM, hz + 0.3 * PPM, 1.8 * PPM, 2.8 * PPM, 0.6 * PPM);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Beech, with the grain along the cheeks' length (u). */
export function woodTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 128;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  ctx.fillStyle = "#b88d5f";
  ctx.fillRect(0, 0, w, h);
  const rand = random(9);
  for (let i = 0; i < 90; i++) {
    const y = rand() * h;
    const dark = rand() < 0.5;
    ctx.strokeStyle = dark ? `rgba(110,72,40,${0.12 + rand() * 0.22})` : `rgba(230,196,150,${0.08 + rand() * 0.14})`;
    ctx.lineWidth = 0.5 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= w; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.004 + i) * 2.2 + (rand() - 0.5) * 0.8);
    ctx.stroke();
  }
  // beech's little rays
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(120,80,45,${0.15 + rand() * 0.2})`;
    ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 5, 0.8);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
