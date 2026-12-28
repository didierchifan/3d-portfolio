// The project's short description, while its disk is in the Mac: one sentence (ABOUT in home/Axis.jsx),
// put down the way the machine wrote text. On the screen it is the disk's Read Me, opened first, as every
// 1980s software disk had one, or captions over the picture; off it, the sentence under the disk's name
// under the Mac, or a museum label beside it (the Mac 128K is itself in MoMA's collection).
//
// The rules (what makes it this idea; everything else is look.words, tuned at /mac-lab):
//  1. One sentence a project, at most 90 characters (in JetBrains Mono the screen holds four to six rows
//     of 16 to 19; a Read Me too tall for it steps its size down to 11 px, then its margin): it says what
//     the thing is, on its own.
//  2. It shows only while that project's disk is in the drive: once it's in, and it goes the moment the
//     disk starts out. Never in flight, never in a dive.
//  3. The site's faces: JetBrains Mono for the sentence on the screen (the user's call, 2026-12-26), Inter
//     for it off the screen, JetBrains Mono for names. No Chicago, no windows, title bars or dialogs.
//  4. On the screen the letters are whole pixels: thresholded, never dithered (screen.js wordsMask).
//  5. Over a picture they flip the pixels under them (QuickDraw's srcXor), never sit on a box.
//  6. They arrive as the machine writes: paint-on, pop-on or roll-up (line 21's caption styles), never
//     with a fade or a slide.
//  7. At least 11 px on screen, wherever they are.
//  8. The project's picture keeps the screen most of the time: the words take it for a few seconds.
//  9. Screen readers have the sentence from the axis's live line: everything drawn here is hidden from them.
// 10. Reduced motion: pop-on, the insertion point still.
//
// What shows is a pure function of the knobs, the sentence and the time since the disk went in (wordsAt).

import { ABOUT, camel } from "@/app/components/home/Axis";
import { LEAD, RASTER, siteFonts } from "./screen";

export const MAX_CHARS = 90;

/** The museum label's second line, after the year: what kind of work it is. Placeholder copy; rewrite freely. */
export const KIND = {
  "/m-arch": "Drawings, two albums",
  "/teaching": "Teaching and research",
  "/ping-pong-6": "Furniture, a table for six",
  "/punctoranj": "Architecture studio, website",
  "/a-web-gl-story": "Interactive 3D, WebGL",
  "/dj-ing": "Music",
  "/building-websites": "Web design and development",
};

const SCREEN = ["read me", "captions"];
/** Rule 7's floor (px on screen), and the least margin (look.words.margin's), for a Read Me to fit the screen. */
const MIN_SIZE = 11;
const MIN_MARGIN = 0.04;
const LABELS = ["under the Mac", "museum label"];

// ---------- the sentence's rows ----------

let measurer = null;
/** `text` broken into rows `width` px wide at `size` px in `family` at `weight` (words never split). */
export function rowsOf(text, size, weight, width, family) {
  measurer ??= document.createElement("canvas").getContext("2d");
  measurer.font = `${weight} ${size}px ${family}`;
  const rows = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (!line || measurer.measureText(next).width <= width) line = next;
    else {
      rows.push(line);
      line = word;
    }
  }
  if (line) rows.push(line);
  return rows;
}

// ---------- the time line ----------

/**
 * What shows `t` ms after the disk went in.
 * @param rows      the sentence's rows
 * @param k         look.words
 * @param captions  in blocks of `k.rows` rows (the screen's captions); otherwise all the rows at once
 * @param stays     it stays as it ended (the labels); otherwise it goes, and comes back every `k.every` s
 * @param reduced   prefers-reduced-motion: pop-on
 * @param fit       the rows the screen holds: a Read Me with more scrolls up as it's written, as a document does
 * @returns null when nothing shows, else { slots, lines: [{ slot, text, shown }], caret: { slot, at, text, typing } }
 *          (slots: the rows it takes; shown: how many of a row's letters show; the caret: where the next goes)
 */
export function wordsAt(t, rows, k, { captions = false, stays = false, reduced = false, fit = Infinity } = {}) {
  if (!rows.length) return null;
  const style = reduced ? "pop-on" : k.style;
  const per = 1000 / k.cps;
  const scrolls = !captions && rows.length > fit;
  const slots = captions ? Math.min(k.rows, rows.length) : scrolls ? Math.max(1, fit) : rows.length;
  const len = rows.map((r) => r.length);
  const chars = (a, b) => len.slice(a, b).reduce((s, n) => s + n, 0);
  // pop-on and paint-on go caption by caption (a block of rows), each held once all of it shows; roll-up
  // is one stream on the bottom row, the rows above pushed up as a new one starts. A Read Me that scrolls
  // is one block, its window kept on the insertion point
  const blocks = [];
  const step = scrolls ? rows.length : slots;
  if (style !== "roll-up") for (let i = 0; i < rows.length; i += step) blocks.push([i, Math.min(rows.length, i + step)]);
  const blockMs = ([a, b]) => chars(a, b) * per + k.hold;
  const showMs = style === "roll-up" ? chars(0, rows.length) * per + k.hold : blocks.reduce((s, b) => s + blockMs(b), 0);

  let u = t - k.delay;
  if (!stays && k.every > 0) u = (t % (k.delay + showMs + k.every * 1000)) - k.delay;
  // the disk just in: an empty page, its insertion point waiting (captions: nothing yet)
  if (u < 0) return captions ? null : { slots, lines: [], caret: { slot: style === "roll-up" ? slots - 1 : 0, at: 0, text: "", typing: false } };
  if (u >= showMs) {
    if (!stays) return null;
    u = showMs - 1;
  }

  const lines = [];
  if (style === "roll-up") {
    let c = 0;
    for (let r = 0; r < rows.length; r++) if (u >= chars(0, r) * per) c = r;
    const shown = Math.min(len[c], Math.floor((u - chars(0, c) * per) / per));
    for (let r = Math.max(0, c - slots + 1); r <= c; r++) lines.push({ slot: slots - 1 - (c - r), text: rows[r], shown: r === c ? shown : len[r] });
    return { slots, lines, caret: { slot: slots - 1, at: shown, text: rows[c], typing: u < chars(0, rows.length) * per } };
  }
  let b = 0;
  let start = 0;
  while (b < blocks.length - 1 && u >= start + blockMs(blocks[b])) start += blockMs(blocks[b++]);
  const [a, z] = blocks[b];
  const n = style === "pop-on" ? Infinity : Math.floor((u - start) / per);
  let left = n;
  let caret = null;
  for (let r = a; r < z; r++) {
    const shown = Math.max(0, Math.min(len[r], left));
    left -= len[r];
    if (shown > 0 || r === a) {
      lines.push({ slot: r - a, text: rows[r], shown });
      caret = { slot: r - a, at: shown, text: rows[r], typing: n < chars(a, z) };
    }
  }
  if (!scrolls) return { slots, lines, caret };
  // scrolled to the insertion point: the rows above the window have gone up off the screen
  const top = Math.max(0, caret.slot - slots + 1);
  return { slots, lines: lines.filter((l) => l.slot >= top).map((l) => ({ ...l, slot: l.slot - top })), caret: { ...caret, slot: caret.slot - top } };
}

/** The insertion point shows: steady while it writes (and with reduced motion), blinking when it waits. */
const caretOn = (k, caret, t, reduced) => k.caret > 0 && (caret.typing || reduced || Math.floor(t / k.caret) % 2 === 0);

// ---------- the controller ----------

/**
 * Runs the words for MacHome, on its own animation frames.
 * @param mac     createMac's: setWords(spec), rasterScale(), caseBox(), screenBox(), phase
 * @param el      the label's element (MacHome's .mac-home__words)
 * @param label   () → { x, y, w, h }, the disk's name under the Mac (client px: its middle, its top), or null
 * @param floor   () → the client y the label stays above (the how-to line's top)
 * @param onBox   (box | null) → the field's clearing under the label: { x, y, w, h }, centre and half size
 */
export function createWords({ mac, el, label, floor, onBox }) {
  const fonts = siteFonts();
  const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  let k = null;
  let polarity = "mac";
  let disk = null; // { era, at, seen }: the disk in, since when (null while hidden), gone into already
  let hidden = false;
  let ver = 0; // the faces loaded: the rows are measured again
  let domKey = "";
  let shown = false;
  let size = { w: 0, h: 0 }; // the label's, as last laid out
  let raf = 0;
  const rowsCache = new Map();
  const warned = new Set();

  // the screen's face may not be on the page yet: it's loaded for the canvas
  Promise.all([document.fonts?.ready, document.fonts?.load(`${500} 12px ${fonts.mono}`)])
    .catch(() => {})
    .then(() => {
      ver++;
      rowsCache.clear();
    });

  const sentence = (era) => {
    const text = ABOUT[era.path] ?? "";
    if (process.env.NODE_ENV !== "production" && text.length > MAX_CHARS && !warned.has(era.path)) {
      warned.add(era.path);
      console.warn(`[words] ${era.path}: ${text.length} characters, the rule is ${MAX_CHARS} at most`);
    }
    return text;
  };
  // on the screen in JetBrains Mono; the labels off it in Inter (mac.css)
  const rowsFor = (text, width, family = fonts.text, size = k.size) => {
    const key = `${text}|${family}|${size}|${k.weight}|${Math.round(width * 10)}|${ver}`;
    let rows = rowsCache.get(key);
    if (!rows) {
      rows = rowsOf(text, size, k.weight, width, family);
      if (rowsCache.size > 64) rowsCache.clear();
      rowsCache.set(key, rows);
    }
    return rows;
  };

  function hide() {
    if (!shown) return;
    shown = false;
    domKey = "";
    el.hidden = true;
    onBox(null);
  }

  /** The label's rows, written out: each row whole, its unwritten part kept (hidden) so nothing moves. */
  function writeLabel(st, era, museum, caretShows) {
    const parts = [];
    if (museum) {
      const name = document.createElement("span");
      name.className = "mac-home__words-name";
      name.textContent = camel(era.short);
      const meta = document.createElement("span");
      meta.className = "mac-home__words-meta";
      meta.textContent = [era.label ?? era.year, KIND[era.path]].filter(Boolean).join(" · ");
      parts.push(name, meta);
    }
    for (let slot = 0; slot < st.slots; slot++) {
      const row = document.createElement("span");
      row.className = "mac-home__words-row";
      const line = st.lines.find((l) => l.slot === slot);
      const text = line?.text ?? "";
      const at = line?.shown ?? 0;
      const caretHere = caretShows && st.caret.slot === slot;
      row.append(text.slice(0, at));
      if (caretHere) {
        const caret = document.createElement("span");
        caret.className = "mac-home__words-caret";
        row.append(caret);
      }
      if (at < text.length) {
        const rest = document.createElement("span");
        rest.className = "mac-home__words-rest";
        rest.textContent = text.slice(at);
        row.append(rest);
      }
      parts.push(row);
    }
    el.replaceChildren(...parts);
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (!k) return;
    const idle = mac.phase === "idle";
    // gone into: done with (the screen's words come back only with `every`, the labels stay as they ended)
    if (!idle && disk) disk.seen = true;
    const text = disk && disk.at != null && idle ? sentence(disk.era) : "";
    const reduced = reducedMq.matches;
    const t = disk?.at != null ? now - disk.at : 0;

    // ---- the screen ----
    let spec = null;
    if (text && SCREEN.includes(k.mode) && !(disk.seen && k.every <= 0)) {
      const scale = mac.rasterScale();
      const captions = k.mode === "captions";
      // a Read Me too tall for the screen steps its size down to rule 7's floor, then its margin (JetBrains
      // Mono is wide: a long sentence takes five or six rows on a small window); still too tall, it scrolls
      let size = k.size;
      let margin = k.margin;
      // across, only the raster's share on the glass is seen (all of it, unless the lit area has grown
      // past the glass: look.image.fit), and the margin is a share of that (screen.js wordsMask alike)
      const share = mac.glassShare?.() ?? 1;
      const rowsNow = () => rowsFor(text, (RASTER.w * share * (1 - 2 * margin)) / scale, fonts.mono, size);
      const holds = () => Math.floor((RASTER.h - 2 * Math.round(margin * RASTER.w * share)) / Math.round(size * scale * LEAD));
      let rows = rowsNow();
      if (!captions) {
        while (rows.length > holds() && size > MIN_SIZE) {
          size = Math.max(MIN_SIZE, size - 0.5);
          rows = rowsNow();
        }
        while (rows.length > holds() && margin > MIN_MARGIN) {
          margin = Math.max(MIN_MARGIN, Math.round((margin - 0.01) * 100) / 100);
          rows = rowsNow();
        }
      }
      const st = wordsAt(t, rows, k, { captions, reduced, fit: captions ? Infinity : holds() });
      if (st) {
        const caret = !captions && caretOn(k, st.caret, t, reduced) ? st.caret : null;
        const kind = captions ? "over" : "page";
        const key = [
          kind,
          disk.era.path,
          scale.toFixed(4),
          size,
          k.weight,
          k.align,
          margin,
          k.edge,
          polarity,
          st.slots,
          ver,
          st.lines.map((l) => `${l.slot}.${l.shown}.${l.text.length}`).join(","),
          caret ? `${caret.slot}.${caret.at}` : "-",
        ].join("|");
        spec = { kind, key, era: disk.era, slots: st.slots, lines: st.lines, caret, size, weight: k.weight, align: k.align, margin };
      }
    }
    mac.setWords(spec);

    // ---- the labels ----
    if (!text || !LABELS.includes(k.mode)) return hide();
    const museum = k.mode === "museum label";
    const rows = rowsFor(text, k.width);
    const st = wordsAt(disk.seen ? 1e9 : t, rows, k, { stays: true, reduced });
    if (!st) return hide();
    const caretShows = caretOn(k, st.caret, t, reduced);
    const key = [k.mode, disk.era.path, k.size, k.weight, k.width, st.slots, ver, st.lines.map((l) => `${l.slot}.${l.shown}`).join(","), caretShows ? `${st.caret.slot}.${st.caret.at}` : "-"].join("|");
    if (key !== domKey) {
      domKey = key;
      el.style.fontSize = `${k.size}px`;
      el.style.fontWeight = String(k.weight);
      el.style.lineHeight = String(LEAD);
      writeLabel(st, disk.era, museum, caretShows);
      if (!shown) {
        shown = true;
        el.hidden = false;
      }
      size = { w: el.offsetWidth, h: el.offsetHeight };
    }

    // where: under the disk's name under the Mac, or beside the Mac level with its screen (under the
    // case when there's no room beside it, as on a phone)
    let x;
    let y;
    let align = "center";
    let box = null;
    const W = window.innerWidth;
    const bottom = floor() - 4;
    if (!museum) {
      const l = label();
      const c = mac.caseBox();
      x = l?.x ?? (c.left + c.right) / 2;
      y = l ? l.y + l.h + 2 : c.bottom + k.gap;
      if (l) {
        const top = l.y;
        const half = Math.max(size.w, l.w) / 2;
        box = { x, y: (top + y + size.h) / 2, w: half, h: (y + size.h - top) / 2 };
      }
    } else {
      const c = mac.caseBox();
      const right = k.side === "right";
      const fits = right ? c.right + k.gap + size.w <= W - 16 : c.left - k.gap - size.w >= 16;
      if (fits) {
        x = right ? c.right + k.gap : c.left - k.gap;
        y = mac.screenBox().top;
        align = right ? "left" : "right";
      } else {
        x = (c.left + c.right) / 2;
        y = Math.min(c.bottom + k.gap, bottom - size.h);
      }
    }
    if (!box) {
      const left = align === "left" ? x : align === "right" ? x - size.w : x - size.w / 2;
      box = { x: left + size.w / 2, y: y + size.h / 2, w: size.w / 2, h: size.h / 2 };
    }
    const shift = align === "center" ? "-50%" : align === "right" ? "-100%" : "0";
    el.dataset.align = align;
    el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translateX(${shift})`;
    onBox(box);
  }
  raf = requestAnimationFrame(tick);

  return {
    setLook(look) {
      k = look.words;
      polarity = look.screen.polarity;
      domKey = "";
    },
    /** A disk is in: its era's words start (`seen`: it went in out of sight, coming home from its page). */
    load(era, { seen = false } = {}) {
      disk = { era, at: hidden ? null : performance.now(), seen };
    },
    /** The disk starts out: its words go at once. */
    eject() {
      disk = null;
    },
    /** Out of sight (a phone's lock screen): the words wait, and start once it's in sight. */
    hold(on) {
      hidden = !!on;
      if (!hidden && disk && disk.at == null) disk.at = performance.now();
    },
    /** The room the sentence takes under the disk's name, "under the Mac" (px): the longest sentence's, so
     *  the disk's stop under the Mac doesn't move from one era to the next. */
    reserve() {
      if (!k || k.mode !== "under the Mac") return 0;
      const most = Math.max(1, ...Object.values(ABOUT).map((text) => rowsFor(text, k.width).length));
      return Math.ceil(most * k.size * LEAD) + 2;
    },
    destroy() {
      cancelAnimationFrame(raf);
      onBox(null);
    },
  };
}
