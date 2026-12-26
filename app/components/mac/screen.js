// What the Macintosh's screen shows, made the way the 1984 machine would have: drawn at its 512 × 342
// raster, then reduced to one bit with Bill Atkinson's dither (MacPaint's). Only 6/8 of each pixel's
// error is passed on, so highlights blow out and shadows close up: crisp, high-contrast pictures.
//
// Everything is laid out in the "match window": the part of the raster that becomes the viewport when
// the dive ends (cover-fit, so a phone's tall viewport is a strip down the middle). The same layout is
// drawn twice, once at 512 × 342 for the tube and once at the viewport's resolution for the resolve,
// so at the match the screen's pixel n is the page's pixel n.
import { TONES } from "@/app/components/time-travel/stations";

export const RASTER = { w: 512, h: 342 };
/** The glow's buffer: a quarter of the raster, blurred. */
export const GLOW = { w: 128, h: 86 };

/** The raster's share that becomes the viewport at the match: texture space (y down), cover-fit. */
export function matchWindow(aspect) {
  const ra = RASTER.w / RASTER.h;
  const w = aspect >= ra ? 1 : aspect / ra;
  const h = aspect >= ra ? ra / aspect : 1;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

// ---------- the site's faces, for the canvas ----------

/** next/font's family names: Archivo (the time travel's display face, with its width axis) and Inter. */
export function siteFonts() {
  const html = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body);
  return {
    display: html.getPropertyValue("--font-archivo").trim() || "Archivo, system-ui, sans-serif",
    text: body.getPropertyValue("--font-inter").trim() || html.getPropertyValue("--font-inter").trim() || "Inter, system-ui, sans-serif",
  };
}

export function loadFonts(fonts) {
  if (!document.fonts?.load) return Promise.resolve();
  return Promise.all([document.fonts.load(`800 100px ${fonts.display}`), document.fonts.load(`600 40px ${fonts.text}`)]).catch(() => {});
}

function setFont(ctx, font, stretch = "normal") {
  ctx.font = font;
  if ("fontStretch" in ctx) ctx.fontStretch = stretch;
}

// ---------- colours ----------

/** One bit: lit (the phosphor) or dark (the glass). `polarity` "era": a dark era's screen is lit text on dark. */
export function bitColors(era, polarity) {
  const dark = polarity === "era" && era.tone === "ink";
  return dark ? { bg: "#000", fg: "#fff" } : { bg: "#fff", fg: "#000" };
}

/** The page's own colours, for the resolve: the era's tone, and text in the site's ink or white. */
export function pageColors(era) {
  const bg = TONES[era.tone] ?? TONES.ink;
  return { bg, fg: era.tone === "paper" ? TONES.ink : "#f5f5f7" };
}

// ---------- the two contents ----------

function wrap(ctx, text, width, max) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > max) {
    lines.length = max;
    lines[max - 1] = `${lines[max - 1].replace(/\s+\S*$/, "")}…`;
  }
  return lines;
}

/** The card: the year in Archivo, widened, and the era's title in Inter under it, centred in the box. */
function drawCard(ctx, box, era, fg, fonts, look) {
  const { x, y, w, h } = box;
  const cx = x + w / 2;
  let size = Math.min(h * look.yearSize, w * 0.34);
  setFont(ctx, `800 ${size}px ${fonts.display}`, "expanded");
  const yearW = ctx.measureText(String(era.year)).width;
  if (yearW > w * 0.86) {
    size *= (w * 0.86) / yearW;
    setFont(ctx, `800 ${size}px ${fonts.display}`, "expanded");
  }
  const titleSize = Math.max(size * look.titleSize, 6);
  setFont(ctx, `600 ${titleSize}px ${fonts.text}`);
  const lines = wrap(ctx, era.title, w * 0.82, 2);
  const lead = titleSize * 1.22;
  // the block (year, gap, title lines) centred on the box's middle
  const block = size * 0.74 + titleSize * 0.9 + lead * lines.length;
  const top = y + (h - block) / 2;

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  setFont(ctx, `800 ${size}px ${fonts.display}`, "expanded");
  ctx.fillText(String(era.year), cx, top + size * 0.74);
  setFont(ctx, `600 ${titleSize}px ${fonts.text}`);
  lines.forEach((line, i) => ctx.fillText(line, cx, top + size * 0.74 + titleSize * 0.9 + lead * (i + 0.8)));
}

/** The page: its screenshot, cover-fitted into the box. */
function drawPage(ctx, box, image) {
  const { x, y, w, h } = box;
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const iw = image.naturalWidth * scale;
  const ih = image.naturalHeight * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(image, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  ctx.restore();
}

/**
 * No disk in: the desktop's grey (every other pixel lit) and, in the middle, a disk with a question mark
 * (our drawing, on a grid of whole "units" so its edges stay crisp). `blink` shows the mark.
 */
let checker = null;
function paintEmpty(ctx, w, h, box, blink, fonts) {
  if (!checker || checker.width !== w || checker.height !== h) {
    checker = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) checker.data.fill((x + y) & 1 ? 255 : 0, (y * w + x) * 4, (y * w + x) * 4 + 3);
    for (let i = 3; i < checker.data.length; i += 4) checker.data[i] = 255;
  }
  ctx.putImageData(checker, 0, 0);
  const u = Math.max(2, Math.floor(Math.min(box.w, box.h) / 64)); // px per unit; the disk is 30 × 32 units
  const ox = Math.round(box.x + box.w / 2 - 15 * u);
  const oy = Math.round(box.y + box.h / 2 - 16 * u);
  const rect = (x0, y0, x1, y1, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(ox + x0 * u, oy + y0 * u, (x1 - x0) * u, (y1 - y0) * u);
  };
  const body = (inset, c) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(ox + inset * u, oy + inset * u);
    ctx.lineTo(ox + (27 - inset * 0.4) * u, oy + inset * u);
    ctx.lineTo(ox + (30 - inset) * u, oy + (3 + inset * 0.4) * u);
    ctx.lineTo(ox + (30 - inset) * u, oy + (32 - inset) * u);
    ctx.lineTo(ox + inset * u, oy + (32 - inset) * u);
    ctx.closePath();
    ctx.fill();
  };
  body(0, "#000");
  body(1, "#fff");
  rect(8, 0, 22, 11, "#000"); // the shutter…
  rect(9, 1, 21, 10, "#fff");
  rect(16, 2, 19, 8, "#000"); // …its window
  rect(4, 15, 26, 32, "#000"); // the label
  rect(5, 16, 25, 31, "#fff");
  if (blink) {
    ctx.fillStyle = "#000";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    setFont(ctx, `800 ${12 * u}px ${fonts.display}`);
    ctx.fillText("?", ox + 15 * u, oy + 23.8 * u);
  }
}

/** Paint `content` ({ era, mode: "card" | "page", shot }) into a canvas of size w × h, laid out in `box`. */
function paint(ctx, w, h, box, content, colors, fonts, look) {
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, w, h);
  if (content.mode === "page" && content.shot) drawPage(ctx, box, content.shot);
  else drawCard(ctx, box, content.era, colors.fg, fonts, look);
}

// ---------- one bit ----------

const LINEAR = new Float32Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/**
 * Atkinson's error diffusion: each pixel goes to 0 or 1 and an eighth of its error goes to each of six
 * neighbours (right, right+2, the three below, and two below). The other quarter is dropped.
 */
export function atkinson(lum, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const old = lum[i];
      const bit = old >= 0.5 ? 1 : 0;
      out[i] = bit * 255;
      const e = (old - bit) / 8;
      if (x + 1 < w) lum[i + 1] += e;
      if (x + 2 < w) lum[i + 2] += e;
      if (y + 1 < h) {
        if (x > 0) lum[i + w - 1] += e;
        lum[i + w] += e;
        if (x + 1 < w) lum[i + w + 1] += e;
      }
      if (y + 2 < h) lum[i + 2 * w] += e;
    }
  }
  return out;
}

// The watch: the Mac at work (reading a disk). Our drawing, 16 × 16: X ink, o its white edge, the
// rest left as it is. Its hands say three o'clock. (Off the screen too: the pointer while the page isn't
// live yet, busy.js.)
export const WATCH = [
  "    oXXXXXXo    ",
  "    oXooooXo    ",
  "   ooXXXXXXoo   ",
  "  ooXooooooXoo  ",
  " ooXoooXooooXoo ",
  " oXooooXoooooXo ",
  " oXooooXoooooXo ",
  " oXooooXXXXooXXX",
  " oXooooooooooXXX",
  " oXooooooooooXo ",
  " oXooooooooooXo ",
  " ooXooooooooXoo ",
  "  ooXooooooXoo  ",
  "   ooXXXXXXoo   ",
  "    oXooooXo    ",
  "    oXXXXXXo    ",
];

/** Stamps the watch, `u` bits a cell, in the middle of `box`, onto the one-bit picture. */
function stampWatch(bits, w, h, box, u = Math.max(2, Math.round(Math.min(box.w, box.h) / 110))) {
  const ox = Math.round(box.x + box.w / 2 - 8 * u);
  const oy = Math.round(box.y + box.h / 2 - 8 * u);
  WATCH.forEach((row, r) => {
    for (let c = 0; c < 16; c++) {
      const ch = row[c];
      if (ch === " ") continue;
      const v = ch === "X" ? 0 : 255;
      for (let y = oy + r * u; y < oy + (r + 1) * u; y++) {
        if (y < 0 || y >= h) continue;
        for (let x = ox + c * u; x < ox + (c + 1) * u; x++) if (x >= 0 && x < w) bits[y * w + x] = v;
      }
    }
  });
}

let rasterCanvas = null;

/** The tube's picture: `content` at 512 × 342, one bit (255 lit, 0 dark); `content.watch`, the watch over it. */
export function renderBits(content, look, fonts, aspect) {
  const { w, h } = RASTER;
  rasterCanvas ??= Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = rasterCanvas.getContext("2d", { willReadFrequently: true });
  const win = matchWindow(aspect);
  const box = { x: win.x * w, y: win.y * h, w: win.w * w, h: win.h * h };
  if (content.mode === "empty") paintEmpty(ctx, w, h, box, content.blink, fonts);
  else {
    const colors = content.mode === "page" ? { bg: pageColors(content.era).bg, fg: "#000" } : bitColors(content.era, look.polarity);
    paint(ctx, w, h, box, content, colors, fonts, look);
  }
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  const { contrast, bias } = look;
  for (let i = 0; i < w * h; i++) {
    // contrast in perceptual terms, then dithered in linear light, as the eye averages it
    const g = (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255;
    const v = Math.min(1, Math.max(0, (g - 0.5) * contrast + 0.5 + bias));
    lum[i] = LINEAR[Math.round(v * 255)];
  }
  const bits = atkinson(lum, w, h);
  if (content.watch) stampWatch(bits, w, h, box);
  return bits;
}

/** The watch over a picture renderBits made (for a screen of this aspect), in place. */
export function watchOver(bits, aspect) {
  const { w, h } = RASTER;
  const win = matchWindow(aspect);
  stampWatch(bits, w, h, { x: win.x * w, y: win.y * h, w: win.w * w, h: win.h * h });
}

/** The phosphor's bloom: the bits averaged into a quarter-size buffer and blurred twice. */
export function renderGlow(bits) {
  const { w, h } = RASTER;
  const gw = GLOW.w;
  const gh = GLOW.h;
  let a = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let sum = 0;
      let n = 0;
      for (let dy = 0; dy < 4; dy++) {
        const sy = y * 4 + dy;
        if (sy >= h) continue;
        for (let dx = 0; dx < 4; dx++) {
          sum += bits[sy * w + x * 4 + dx];
          n++;
        }
      }
      a[y * gw + x] = sum / n;
    }
  }
  let b = new Float32Array(gw * gh);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        let sum = 0;
        let n = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const sy = y + dy;
          if (sy < 0 || sy >= gh) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const sx = x + dx;
            if (sx < 0 || sx >= gw) continue;
            sum += a[sy * gw + sx];
            n++;
          }
        }
        b[y * gw + x] = sum / n;
      }
    }
    [a, b] = [b, a];
  }
  return Uint8Array.from(a, (v) => Math.round(v));
}

/** The page at the viewport's resolution, for the resolve: the same layout, in its own colours. */
export function renderSource(canvas, content, look, fonts, width, height) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d");
  const colors = pageColors(content.era);
  paint(ctx, width, height, { x: 0, y: 0, w: width, h: height }, content, colors, fonts, look);
  return colors.bg;
}
