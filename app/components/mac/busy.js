// Not live yet. Late in the dive the Mac's screen has become the page, and until the page itself takes
// presses (arrive.js) what looks like it is a picture of it. The 1984 Mac said "busy" with its wristwatch
// pointer, and kept the clicks made meanwhile in its event queue for the program to take once it was free.
// So here: the pointer is the watch the screen shows while it reads a disk (screen.js); a tap on a phone,
// where there's no pointer, shows the watch where it lands; and a click made meanwhile is held and handed
// to the page at the same spot once it's live (the picture is the page at rest, at 1:1: the same thing is
// under it). The watch shows only if the wait lasts; it can tick; and the picture can be dimmed as System 1
// dimmed what couldn't be used, a 50% grey stipple. Nothing else on the page changes.

import { WATCH } from "./screen";

const ATTR = "data-mac-busy";
const STYLE_ID = "mac-busy-css";
/** A press that moves further than this is a drag or a scroll: not held. */
const MOVE = 5;
/** Over everything the trip puts up (the cover 1000, its shield 1001). */
const Z = 1002;

// ---------- the watch ----------

// The hands in WATCH ([row, col]): the long one up to twelve, the short one to three.
const HANDS = [
  [4, 7],
  [5, 7],
  [6, 7],
  [7, 7],
  [7, 8],
  [7, 9],
  [7, 10],
];
// Where the long hand ends, from twelve round: eight steps, as the later Macs' animated watch went round.
const TIPS = [
  [4, 7],
  [5, 9],
  [7, 10],
  [9, 9],
  [10, 7],
  [9, 5],
  [7, 4],
  [5, 5],
];

/** The watch with its long hand at `step` of 8 (0: twelve, WATCH itself), as rows of X o and space. */
function watchRows(step) {
  if (step === 0) return WATCH;
  const g = WATCH.map((row) => row.split(""));
  for (const [r, c] of HANDS) g[r][c] = "o";
  const ink = (r0, c0, r1, c1) => {
    // Bresenham, cell by cell
    let [r, c] = [r0, c0];
    const [dr, dc] = [Math.abs(r1 - r0), Math.abs(c1 - c0)];
    const [sr, sc] = [Math.sign(r1 - r0), Math.sign(c1 - c0)];
    let err = dc - dr;
    for (;;) {
      g[r][c] = "X";
      if (r === r1 && c === c1) break;
      const e2 = 2 * err;
      if (e2 > -dr) {
        err -= dr;
        c += sc;
      }
      if (e2 < dc) {
        err += dc;
        r += sr;
      }
    }
  };
  ink(7, 7, 7, 10);
  ink(7, 7, ...TIPS[step]);
  return g.map((row) => row.join(""));
}

/** The watch drawn `px` pixels a bit: X black, o white, the rest clear. */
function watchURL(rows, px) {
  const c = Object.assign(document.createElement("canvas"), { width: 16 * px, height: 16 * px });
  const g = c.getContext("2d");
  rows.forEach((row, r) => {
    for (let k = 0; k < 16; k++) {
      if (row[k] === " ") continue;
      g.fillStyle = row[k] === "X" ? "#000" : "#fff";
      g.fillRect(k * px, r * px, px, px);
    }
  });
  return c.toDataURL();
}

const frames = new Map();
/** A watch's pictures, at 1× and 2× the CSS size (`size` CSS px a bit). */
function watchFrame(step, size) {
  const key = `${step}:${size}`;
  if (!frames.has(key)) {
    const rows = watchRows(step);
    frames.set(key, { x1: watchURL(rows, size), x2: watchURL(rows, size * 2) });
  }
  return frames.get(key);
}

/** The pointer's rule: the watch, its middle the hot spot (the 1984 watch's), the system's wait cursor under it. */
function cursorCSS({ x1, x2 }, size) {
  const at = `${8 * size} ${8 * size}`;
  const rule = (value) => `html[${ATTR}], html[${ATTR}] * { cursor: ${value} ${at}, wait !important; }`;
  // the plain one first: a browser keeps the last rule it can read
  return [rule(`url(${x1})`), rule(`-webkit-image-set(url(${x1}) 1x, url(${x2}) 2x)`), rule(`image-set(url(${x1}) 1x, url(${x2}) 2x)`)].join("\n");
}

// ---------- the state ----------

let state = null;

/** Presses are held now, as `opts` says (look.busy, and `cell`, the field's dither cell, CSS px). Again: kept. */
export function holdPresses(opts) {
  if (state || typeof window === "undefined") return;
  const s = {
    opts: { ...opts, size: Math.max(1, Math.round(opts.size)) },
    shown: false,
    step: 0,
    held: null,
    press: null,
    stamps: [],
    queued: [],
    dim: null,
    style: null,
    timers: [],
  };
  state = s;

  const onDown = (e) => {
    s.press = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId, type: e.pointerType } : null;
  };
  const onUp = (e) => {
    const p = s.press;
    s.press = null;
    if (!p || p.id !== e.pointerId || Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE) return;
    // the last click counts (a second one means the same, sooner)
    if (s.opts.early === "held and delivered") s.held = { x: e.clientX, y: e.clientY, type: p.type };
    if (p.type === "touch") stamp(s, e.clientX, e.clientY);
  };
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("pointerup", onUp, true);
  s.timers.push(() => {
    window.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("pointerup", onUp, true);
  });

  if (s.opts.signal === "off") return;
  // only if the wait lasts: a watch for a frame is noise
  const t = setTimeout(() => show(s), s.opts.delay);
  s.timers.push(() => clearTimeout(t));
}

function show(s) {
  if (state !== s) return;
  s.shown = true;
  const { size } = s.opts;
  s.style = document.getElementById(STYLE_ID) ?? Object.assign(document.createElement("style"), { id: STYLE_ID });
  s.style.textContent = cursorCSS(watchFrame(0, size), size);
  document.head.appendChild(s.style);
  document.documentElement.setAttribute(ATTR, "");
  if (s.opts.signal === "watch + dim" && s.opts.dim > 0) {
    // System 1's grey: every other dot, a checkerboard in the field's cell
    const ink = `rgba(0, 0, 0, ${s.opts.dim})`;
    const c = Math.max(1, Math.round(s.opts.cell));
    s.dim = document.createElement("div");
    s.dim.setAttribute("aria-hidden", "true");
    Object.assign(s.dim.style, {
      position: "fixed",
      inset: "0",
      zIndex: String(Z),
      pointerEvents: "none",
      backgroundImage: `conic-gradient(${ink} 25%, transparent 0 50%, ${ink} 0 75%, transparent 0)`,
      backgroundSize: `${2 * c}px ${2 * c}px`,
    });
    document.body.appendChild(s.dim);
  }
  for (const [x, y] of s.queued) stamp(s, x, y);
  s.queued = [];
  if (s.opts.watch === "ticking") {
    const id = setInterval(() => {
      s.step = (s.step + 1) % TIPS.length;
      const f = watchFrame(s.step, size);
      s.style.textContent = cursorCSS(f, size);
      for (const el of s.stamps) el.src = f.x2;
    }, s.opts.tick);
    s.timers.push(() => clearInterval(id));
  }
}

/** The watch where a finger landed (no pointer on a phone), till the page takes the tap. */
function stamp(s, x, y) {
  if (s.opts.signal === "off") return;
  if (!s.shown) return void s.queued.push([x, y]);
  const px = 16 * s.opts.size;
  const el = document.createElement("img");
  el.alt = "";
  el.src = watchFrame(s.step, s.opts.size).x2;
  Object.assign(el.style, {
    position: "fixed",
    left: `${Math.round(x - px / 2)}px`,
    top: `${Math.round(y - px / 2)}px`,
    width: `${px}px`,
    height: `${px}px`,
    zIndex: String(Z + 1),
    pointerEvents: "none",
    imageRendering: "pixelated",
  });
  document.body.appendChild(el);
  s.stamps.push(el);
}

/** Presses are the page's again. `deliver`: the click held meanwhile goes to what's under it now. */
export function releasePresses(deliver) {
  const s = state;
  if (!s) return;
  state = null;
  for (const stop of s.timers) stop();
  document.documentElement.removeAttribute(ATTR);
  s.style?.remove();
  s.dim?.remove();
  for (const el of s.stamps) el.remove();
  if (deliver && s.held) click(s.held);
}

export const holdingPresses = () => !!state;

// ---------- the click, handed on ----------

/** What's under (x, y), into a same-origin frame (scaled, as /punctoranj's is) once. */
function under(x, y) {
  const el = document.elementFromPoint(x, y);
  if (el?.tagName !== "IFRAME") return { el, x, y, view: window };
  try {
    const doc = el.contentDocument;
    if (!doc) return { el, x, y, view: window };
    const r = el.getBoundingClientRect();
    const sx = el.offsetWidth ? r.width / el.offsetWidth : 1;
    const sy = el.offsetHeight ? r.height / el.offsetHeight : 1;
    const ix = (x - r.left) / sx - el.clientLeft;
    const iy = (y - r.top) / sy - el.clientTop;
    const inner = doc.elementFromPoint(ix, iy);
    return inner ? { el: inner, x: ix, y: iy, view: el.contentWindow } : { el, x, y, view: window };
  } catch {
    return { el, x, y, view: window }; // another origin's: the frame itself
  }
}

function click({ x, y, type }) {
  const { el, x: cx, y: cy, view } = under(x, y);
  if (!el) return;
  const at = { bubbles: true, cancelable: true, composed: true, view, clientX: cx, clientY: cy, screenX: cx, screenY: cy, button: 0 };
  const pointer = { ...at, pointerId: 1, pointerType: type === "touch" ? "touch" : "mouse", isPrimary: true, width: 1, height: 1 };
  const P = view.PointerEvent ?? PointerEvent;
  const M = view.MouseEvent ?? MouseEvent;
  el.dispatchEvent(new P("pointerdown", { ...pointer, buttons: 1, pressure: 0.5 }));
  el.dispatchEvent(new M("mousedown", { ...at, buttons: 1, detail: 1 }));
  el.closest?.("a[href], button, input, select, textarea, [tabindex]")?.focus?.({ preventScroll: true });
  el.dispatchEvent(new P("pointerup", { ...pointer, buttons: 0, pressure: 0 }));
  el.dispatchEvent(new M("mouseup", { ...at, buttons: 0, detail: 1 }));
  el.dispatchEvent(new M("click", { ...at, buttons: 0, detail: 1 }));
}
