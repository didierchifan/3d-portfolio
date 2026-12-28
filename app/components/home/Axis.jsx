"use client";
// The homepage's time axis: the real axis's eras and look, centred on the screen, endless.
// Drag anywhere (or scroll) to slide it under the needle; let go and it coasts, then springs onto an
// era. Tap an era to travel there. Positions are in steps: the eras sit one step apart in year order,
// however many years lie between them (a year with no era takes no room). In loop mode the eras repeat.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { STATIONS } from "@/app/components/time-travel/stations";

// The phone's buttons are LiquidGlass's (app/components/liquid-glass). Fetched only on touch screens,
// where they're drawn; the glass engine is shared with the lock screen's slide.
const GlassButton = dynamic(() => import("@/app/components/liquid-glass/glass-button").then((m) => m.GlassButton), { ssr: false });

const ERAS = STATIONS.filter((s) => !s.range).sort((a, b) => a.year - b.year);
/** Each era's step on the axis: its place in year order. */
const STEP = new Map(ERAS.map((s, i) => [s.path, i]));
const at = (s) => STEP.get(s.path);
const MIN = 0;
const MAX = ERAS.length - 1;

/** A year → its place on the axis: an era's year is its step; a year between two eras falls between them. */
function stepOf(year) {
  const i = ERAS.findIndex((s) => s.year >= year);
  if (i === 0) return year - ERAS[0].year;
  if (i < 0) return MAX + year - ERAS[MAX].year;
  const [a, b] = [ERAS[i - 1].year, ERAS[i].year];
  return i - 1 + (year - a) / (b - a);
}

export const AXIS = {
  mode: { value: "loop", options: { loop: "loop", endless: "endless" }, label: "ends" },
  gap: { value: 2, min: 1, max: 8, step: 1, label: "loop gap (steps)" },
  // the room between two eras, whatever the years between them (the key keeps its old name for saved configs)
  yearPx: { value: 160, min: 60, max: 360, step: 1, label: "step (px)" },
  size: { value: 1.2, min: 0.8, max: 2, step: 0.05, label: "size" },
  text: { value: 12, min: 9, max: 18, step: 1, label: "text (px)" },
  // on touch screens titles, years and the explanation are this size on screen (whatever the axis's size)
  phoneText: { value: 20, min: 12, max: 28, step: 1, label: "phone text (px)" },
  needle: { value: 18, min: 6, max: 60, step: 1, label: "needle (px)" },
  friction: { value: 350, min: 80, max: 1500, step: 10, label: "coast (ms)" },
  snap: { value: "era", options: { era: "era", step: "year", off: "off" }, label: "snap to" },
  stiffness: { value: 140, min: 20, max: 500, step: 5, label: "snap spring" },
  follow: { value: true, label: "flies with cam" },
};

/**
 * The axis names eras in camelCase: "A WebGL Story" → aWebGLStory, "DJ-ing" → djIng, "M.Arch." → mArch.
 * Presentation only (CSS can't camelCase): stations.js keeps the real names, and screen readers get them.
 */
export function camel(text) {
  return text
    .split(/[\s.\-–_]+/)
    .filter(Boolean)
    .map((w, i) => {
      const shouting = w.length > 1 && w === w.toUpperCase() && /[A-Z]/.test(w);
      const word = shouting ? w.toLowerCase() : w;
      return (i === 0 ? word[0].toLowerCase() : word[0].toUpperCase()) + word.slice(1);
    })
    .join("");
}
/** One name per era, whether or not it's at the needle: the short one, camelCased. */
const NAMES = new Map(ERAS.map((s) => [s.path, camel(s.short)]));
const nameOf = (s) => NAMES.get(s.path);

/**
 * What the era at the needle says about itself, under its year. Placeholder copy, written from each
 * page's own description; rewrite freely. Keep each to one sentence (it has room for two lines) of at
 * most 90 characters: the Mac's screen writes it out in about three rows (mac/words.js).
 */
export const ABOUT = {
  "/m-arch": "Two albums of drawings from my architecture master’s.",
  "/teaching": "Teaching the first-year studio at UAUIM Bucharest, and starting my PhD.",
  "/ping-pong-6": "A hexagonal table for up to six players, winner at Romanian Design Week.",
  "/punctoranj": "My architecture studio, and its website, live.",
  "/a-web-gl-story": "A room in 3D, built with WebGL, to play with in the browser.",
  "/dj-ing": "Two turntables and a mixer to play. Nothing is synced: beatmatch by ear.",
  "/building-websites": "The websites I’ve built most recently.",
};

const GAP = 24; // the least room between two titles, so neighbours never read as one phrase

/** Era instances with a position in [lo, hi]. */
function instancesIn(lo, hi, mode, period) {
  const out = [];
  if (mode === "endless") {
    for (const s of ERAS) if (at(s) >= lo && at(s) <= hi) out.push({ key: s.path, pos: at(s), s });
    return out;
  }
  const k0 = Math.floor((lo - MAX) / period);
  const k1 = Math.ceil((hi - MIN) / period);
  for (let k = k0; k <= k1; k++) {
    for (const s of ERAS) {
      const pos = at(s) + k * period;
      if (pos >= lo && pos <= hi) out.push({ key: `${s.path}@${k}`, pos, s });
    }
  }
  return out;
}

function nearest(pos, mode, period) {
  const pool = mode === "endless" ? ERAS.map((s) => ({ key: s.path, pos: at(s), s })) : instancesIn(pos - period, pos + period, mode, period);
  return pool.reduce((best, i) => (Math.abs(i.pos - pos) < Math.abs(best.pos - pos) ? i : best), pool[0]);
}

/**
 * Titles sit centred over their eras. The era at the needle always shows; then, walking outward on
 * each side, a title that would touch the one before it hides.
 */
function placeTitles(instances, now, ref, ppy, size) {
  // JetBrains Mono: every glyph advances 0.6em, plus the title's 2px side padding
  const half = (i) => (4 + [...nameOf(i.s)].length * size * 0.6) / 2;
  const show = {};
  const x = (i) => (i.pos - ref) * ppy;
  const others = instances.filter((i) => i !== now);
  const future = others.filter((i) => i.pos > ref).sort((a, b) => a.pos - b.pos);
  const past = others.filter((i) => i.pos < ref).sort((a, b) => b.pos - a.pos);

  let reach = 0;
  if (now) {
    show[now.key] = true;
    reach = half(now);
  }
  let edge = reach;
  for (const i of future) {
    const at = x(i);
    if (at - half(i) >= edge + GAP) [show[i.key], edge] = [true, at + half(i)];
  }
  edge = -reach;
  for (const i of past) {
    const at = x(i);
    if (at + half(i) <= edge - GAP) [show[i.key], edge] = [true, at - half(i)];
  }
  return show;
}

/** Phones and tablets: no hover, a finger for a pointer. They get bigger text and buttons for the keys. */
export const TOUCH = "(hover: none) and (pointer: coarse)";

/**
 * `start`: the year to open on (an era's, as both pages pass).
 * `tapTravels`: a tap on an era travels there (the default); off, it only brings the era under the needle,
 *   and travelling is left to Enter, Space, the phone's travel key and the page's own ways (MacHome).
 * `hint`: the how-to line's copy, { keys: [line, line], touch: [line, line] } (HINT by default).
 */
const Axis = forwardRef(function Axis({ knobs, start: startYear = ERAS[MAX].year, disabled = false, tapTravels = true, hint: hintCopy = HINT, onTravel }, ref) {
  const start = stepOf(startYear);
  const tapTravelsRef = useRef(tapTravels);
  tapTravelsRef.current = tapTravels;
  // client-only (the homepage loads without SSR), so the first render already knows
  const [touch, setTouch] = useState(() => window.matchMedia(TOUCH).matches);
  useEffect(() => {
    const mq = window.matchMedia(TOUCH);
    const on = () => setTouch(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  // sizes in axis px: on a phone, whatever makes them phoneText on screen once the axis is scaled
  const textPx = touch ? knobs.phoneText / knobs.size : knobs.text;
  const aboutPx = touch ? knobs.phoneText / knobs.size : 10;
  const root = useRef(null);
  const track = useRef(null);
  const hint = useRef(null);
  const period = MAX - MIN + knobs.gap;
  const ppy = knobs.yearPx;
  const k = useRef(knobs);
  k.current = knobs;

  const m = useRef({ pos: start, vel: 0, target: null, then: null, drag: null, samples: [], wheelAt: 0 });
  const [view, setView] = useState(() => ({ anchor: Math.round(start), now: nearest(start, knobs.mode, period)?.key }));
  const viewRef = useRef(view);
  viewRef.current = view;
  // The anchor the DOM is laid out around right now. The frame loop offsets the track from this one,
  // not from the anchor it just computed: React commits a new anchor's `left`s a task later (after
  // that frame is painted), and offsetting early showed everything one step off for a frame.
  const laidOut = useRef(view.anchor);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const onTravelRef = useRef(onTravel);
  onTravelRef.current = onTravel;

  const scale = () => k.current.size;
  // for light(): the axis's scale right now (it grows during a dive), what was last drawn, and which eras are lit
  const camScale = useRef(knobs.size);
  const drawn = useRef({ eras: [], textPx: 12, needle: 18, ppy: knobs.yearPx });
  const lit = useRef(new Set());
  const halfSteps = () => Math.ceil(window.innerWidth / 2 / (ppy * scale())) + 2;

  /** The era instance at a position (within half a step of it), or null. */
  const eraKeyAt = (pos) => {
    const i = nearest(pos, k.current.mode, MAX - MIN + k.current.gap);
    return i && Math.abs(i.pos - pos) < 0.5 ? i.key : null;
  };

  const snapTarget = useCallback((pos) => {
    const { snap, mode } = k.current;
    if (snap === "off") return null;
    if (snap === "year") return Math.round(pos);
    return nearest(pos, mode, MAX - MIN + k.current.gap).pos;
  }, []);

  /** Glide an era instance (or a year) under the needle; `then` runs once it has settled. */
  const glideTo = useCallback((pos, then = null) => {
    const s = m.current;
    s.target = pos;
    s.then = then;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      /** The dive carries the axis toward the camera: it grows from the needle and fades. */
      setCamera(zoom, opacity) {
        const el = root.current;
        if (!el) return;
        camScale.current = (k.current.follow ? zoom : 1) * scale();
        el.style.transform = `translateY(-50%) scale(${camScale.current})`;
        el.style.opacity = String(opacity);
      },
      /**
       * A light on the field (the Spotlight variant's; null for the rest), in centred CSS px, y up:
       * every era whose title-and-year block it reaches takes the hover look. Called every frame, so
       * it's arithmetic on the eras' positions (no layout reads) and touches the DOM only on change.
       */
      light(l) {
        const el = track.current;
        if (!el) return;
        const { eras, textPx, needle, ppy } = drawn.current;
        const sc = camScale.current;
        const reach = (needle / 2 + 4 + textPx) * sc; // the axis line (y 0) to the title's top / the year's bottom
        const next = new Set();
        if (l && l.presence > 0.5) {
          for (const i of eras) {
            const title = 4 + [...nameOf(i.s)].length * textPx * 0.6;
            const year = 8 + 4 * textPx * 0.6;
            const dx = Math.max(Math.abs(l.x - (i.pos - m.current.pos) * ppy * sc) - (Math.max(title, year) / 2) * sc, 0);
            const dy = Math.max(Math.abs(l.y) - reach, 0);
            if (dx * dx + dy * dy <= l.r * l.r) next.add(i.key);
          }
        }
        const at = (key) => el.querySelector(`[data-era="${CSS.escape(key)}"]`);
        for (const key of lit.current) if (!next.has(key)) at(key)?.removeAttribute("data-lit");
        for (const key of next) if (!lit.current.has(key)) at(key)?.setAttribute("data-lit", "");
        lit.current = next;
      },
      getNow: () => nearest(m.current.pos, k.current.mode, MAX - MIN + k.current.gap),
      /** The era key the axis is gliding to or resting on; null mid-drag, mid-wheel, coasting, or between eras. */
      getTarget() {
        const s = m.current;
        if (s.drag?.moved || s.wheelAt || (s.target == null && s.vel !== 0)) return null;
        return eraKeyAt(s.target ?? s.pos);
      },
      /**
       * Every frame of a glide (a key, a tap, a drag let go) first asks gate(eraKey): till it says yes,
       * the axis keeps its target but holds still. A drag still moves it. Null lets it glide freely.
       */
      gate(fn) {
        m.current.gate = fn;
      },
      /** The how-to line, so the field can clear the dots under it. (Not a phone's keys: their clear glass bends the dots.) */
      hintEl: () => hint.current,
      /**
       * Travel to the era at `path` from elsewhere (the homepage's menu): its instance nearest the needle
       * glides under it, then onTravel, as a tap on it does. False when the axis is disabled.
       */
      travelTo(path) {
        if (disabledRef.current) return false;
        const s = m.current;
        const per = MAX - MIN + k.current.gap;
        const base = s.target ?? s.pos;
        const inst = instancesIn(base - per, base + per, k.current.mode, per)
          .filter((i) => i.s.path === path)
          .sort((a, b) => Math.abs(a.pos - base) - Math.abs(b.pos - base))[0];
        if (!inst) return false;
        onTravelRef.current?.(inst, glideTo);
        return true;
      },
    }),
    [glideTo],
  );

  // The motion loop: drag sets pos directly; otherwise a spring toward the target, or coasting.
  useEffect(() => {
    let raf = 0;
    let prev = performance.now();
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - prev) / 1000, 1 / 20);
      prev = now;
      const s = m.current;
      const { friction, stiffness, mode, gap } = k.current;
      if (!s.drag) {
        if (s.target != null) {
          if (s.gate && !s.gate(eraKeyAt(s.target))) {
            // not yet (gate()): it keeps its target but comes to a quick stop where it is
            s.vel *= Math.exp(-dt / 0.06);
            s.pos += s.vel * dt;
            if (Math.abs(s.vel) < 0.01) s.vel = 0;
          } else {
            const c = 2 * Math.sqrt(stiffness); // critically damped: no overshoot
            for (let i = 0; i < 4; i++) {
              const h = dt / 4;
              s.vel += (stiffness * (s.target - s.pos) - c * s.vel) * h;
              s.pos += s.vel * h;
            }
          }
          // A trip waiting on the glide starts once the era is within a few px; the spring settles on.
          if (s.then && Math.abs(s.target - s.pos) < 0.02) {
            const then = s.then;
            s.then = null;
            then();
          }
          if (s.target != null && Math.abs(s.target - s.pos) < 0.0005 && Math.abs(s.vel) < 0.02) {
            s.pos = s.target;
            s.vel = 0;
            s.target = null;
          }
        } else if (s.vel !== 0) {
          s.vel *= Math.exp(-dt / (friction / 1000));
          s.pos += s.vel * dt;
          if (Math.abs(s.vel) < 0.01) s.vel = 0;
        } else if (s.wheelAt && now - s.wheelAt > 140) {
          s.wheelAt = 0;
          const t = snapTarget(s.pos);
          if (t != null) s.target = t;
        }
      }
      const anchor = Math.round(s.pos);
      const nowI = nearest(s.pos, mode, MAX - MIN + gap);
      const nowKey = nowI && Math.abs(nowI.pos - s.pos) < 0.5 ? nowI.key : null;
      if (track.current) track.current.style.transform = `translate3d(${(laidOut.current - s.pos) * ppy}px, 0, 0)`;
      const v = viewRef.current;
      if (v.anchor !== anchor || v.now !== nowKey) setView({ anchor, now: nowKey });
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [ppy, snapTarget]);

  // Drag anywhere on the page (not on the /controls panel). A press that never moves is a tap: on an era
  // it travels, on the axis it glides there, and anywhere else it does nothing.
  useEffect(() => {
    const surface = root.current?.parentElement;
    if (!surface) return;
    // Presses on the /controls panel and on real buttons aren't drags (capturing them would swallow the click).
    const chrome = (t) => t.closest?.(".hd-rail, .hd-toast, [class*='leva-'], button");
    const down = (e) => {
      if (disabledRef.current || e.button !== 0 || chrome(e.target)) return;
      const s = m.current;
      s.drag = { id: e.pointerId, x: e.clientX, start: s.pos, moved: false, era: e.target.closest?.("[data-era]")?.dataset.era ?? null, onAxis: !!e.target.closest?.(".hd-axis") };
      s.target = null;
      s.then = null;
      s.vel = 0;
      s.samples = [[performance.now(), s.pos]];
      surface.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      const s = m.current;
      const d = s.drag;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x;
      if (!d.moved && Math.abs(dx) < 5) return;
      if (!d.moved) root.current?.setAttribute("data-dragging", "");
      d.moved = true;
      s.pos = d.start - dx / (ppy * scale());
      const now = performance.now();
      s.samples.push([now, s.pos]);
      while (s.samples.length > 2 && now - s.samples[0][0] > 90) s.samples.shift();
    };
    const up = (e) => {
      const s = m.current;
      const d = s.drag;
      if (!d || d.id !== e.pointerId) return;
      s.drag = null;
      root.current?.removeAttribute("data-dragging");
      if (!d.moved) {
        if (d.era) {
          const inst = instancesIn(s.pos - 200, s.pos + 200, k.current.mode, MAX - MIN + k.current.gap).find((i) => i.key === d.era);
          if (inst && tapTravelsRef.current) onTravel?.(inst, glideTo);
          else if (inst) glideTo(inst.pos); // picked, not gone into
        } else if (d.onAxis) {
          const box = root.current.getBoundingClientRect();
          const tapped = s.pos + (e.clientX - (box.left + box.width / 2)) / (ppy * scale());
          glideTo(nearest(tapped, k.current.mode, MAX - MIN + k.current.gap).pos);
        }
        return;
      }
      const [t0, p0] = s.samples[0];
      const [t1, p1] = s.samples[s.samples.length - 1];
      s.vel = t1 > t0 ? ((p1 - p0) / (t1 - t0)) * 1000 : 0;
      if (performance.now() - t1 > 80) s.vel = 0; // held still before letting go
      const projected = s.pos + s.vel * (k.current.friction / 1000);
      const t = snapTarget(projected);
      if (t != null) s.target = t;
    };
    const wheel = (e) => {
      if (disabledRef.current || chrome(e.target)) return;
      e.preventDefault();
      const s = m.current;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      s.target = null;
      s.vel = 0;
      s.pos += delta / (ppy * scale());
      s.wheelAt = performance.now();
    };
    surface.addEventListener("pointerdown", down);
    surface.addEventListener("pointermove", move);
    surface.addEventListener("pointerup", up);
    surface.addEventListener("pointercancel", up);
    surface.addEventListener("wheel", wheel, { passive: false });
    // A horizontal two-finger swipe must slide the axis, not navigate back.
    const html = document.documentElement;
    const prevOverscroll = html.style.overscrollBehaviorX;
    html.style.overscrollBehaviorX = "none";
    return () => {
      surface.removeEventListener("pointerdown", down);
      surface.removeEventListener("pointermove", move);
      surface.removeEventListener("pointerup", up);
      surface.removeEventListener("pointercancel", up);
      surface.removeEventListener("wheel", wheel);
      html.style.overscrollBehaviorX = prevOverscroll;
    };
  }, [ppy, glideTo, snapTarget, onTravel]);

  /** Travel to the era at the needle (mid-glide or mid-drag, the nearest one): Enter, Space, the phone's button. */
  const travelHere = useCallback(() => {
    if (disabledRef.current) return;
    const s = m.current;
    const n = nearest(s.target ?? s.pos, k.current.mode, MAX - MIN + k.current.gap);
    if (n) onTravel?.(n, glideTo);
  }, [glideTo, onTravel]);

  /** Glide to the previous (-1) or next (+1) era: the arrow keys, and the phone's arrow buttons. */
  const step = useCallback(
    (dir) => {
      if (disabledRef.current) return;
      const s = m.current;
      const { mode, gap } = k.current;
      const per = MAX - MIN + gap;
      const base = s.target ?? s.pos;
      const pool = mode === "endless" ? ERAS.map((x) => ({ pos: at(x) })) : instancesIn(base - per, base + per, mode, per);
      const next = pool
        .filter((i) => (dir > 0 ? i.pos > base + 0.01 : i.pos < base - 0.01))
        .sort((a, b) => (a.pos - b.pos) * dir)[0];
      if (next) glideTo(next.pos);
    },
    [glideTo],
  );

  // Keys, page-wide: ← → step to the previous / next era (held, they keep stepping); Enter or Space
  // travels to the era at the needle. A field being typed in keeps its keys, and so does a control
  // reached with Tab; one that only has focus because it was clicked (a picker button) doesn't.
  useEffect(() => {
    // Was the focused control focused by a click? (Chrome turns :focus-visible on at the first keypress
    // after a click, so it can't tell.) Focus that lands right after a pointer press came from it.
    let pressedAt = -Infinity;
    let clicked = false;
    const onPress = () => (pressedAt = performance.now());
    const onFocus = () => (clicked = performance.now() - pressedAt < 600);
    const onKey = (e) => {
      if (disabledRef.current || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      if (t !== document.body && t !== root.current && !clicked) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        step(e.key === "ArrowRight" ? 1 : -1);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault(); // a clicked button that still holds focus doesn't fire again
        if (!e.repeat) travelHere();
      }
    };
    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("focusin", onFocus, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("focusin", onFocus, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [step, travelHere]);

  // What to draw: the steps and eras within reach of the screen, laid out around the needle's era.
  const { anchor, now } = view;
  const { lo, hi, eras, placed, nowEra } = useMemo(() => {
    const half = typeof window === "undefined" ? 12 : halfSteps();
    const lo = anchor - half;
    const hi = anchor + half;
    const eras = instancesIn(lo, hi, knobs.mode, period);
    const nowEra = eras.find((i) => i.key === now) ?? null;
    const placed = placeTitles(eras, nowEra, nowEra ? nowEra.pos : m.current.pos, ppy, textPx);
    // a new era element starts unlit: light() relights it next frame if the light is on it
    lit.current = new Set([...lit.current].filter((key) => eras.some((i) => i.key === key)));
    return { lo, hi, eras, placed, nowEra };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor, now, knobs.mode, knobs.gap, knobs.yearPx, knobs.size, textPx]);
  drawn.current = { eras, textPx, needle: knobs.needle, ppy };

  // The new `left`s and the track's offset change in the same commit, so no frame mixes the two.
  useLayoutEffect(() => {
    laidOut.current = anchor;
    if (track.current) track.current.style.transform = `translate3d(${(anchor - m.current.pos) * ppy}px, 0, 0)`;
  }, [anchor, ppy]);

  const x = (pos) => `${(pos - anchor) * ppy}px`;

  return (
    <>
      <div
        ref={root}
        className="hd-axis"
        role="group"
        aria-roledescription="timeline"
        aria-label="Timeline. Drag, or use the arrow keys, to move between eras; Enter travels."
        tabIndex={disabled ? -1 : 0}
        style={{
          "--hd-ppy": `${ppy}px`,
          "--hd-text": `${textPx}px`,
          "--hd-about-text": `${aboutPx}px`,
          "--hd-needle": `${knobs.needle}px`,
          "--hd-size": knobs.size,
          transform: `translateY(-50%) scale(${knobs.size})`,
        }}
      >
        <div ref={track} className="hd-axis__track">
          <span className="hd-axis__base" style={{ left: x(lo), width: `${(hi - lo) * ppy}px` }} />
          {/* a tick under each era (the era shows its year); years without one take no room */}
          {eras.map((i) => (
            <span key={i.key} className="hd-axis__year" style={{ left: x(i.pos) }} aria-hidden="true" />
          ))}
          {eras.map((i) => {
            const side = i.key === now ? "now" : nowEra ? (i.pos < nowEra.pos ? "past" : "future") : i.pos < m.current.pos ? "past" : "future";
            return (
              <div
                key={i.key}
                className="hd-era"
                data-era={i.key}
                data-side={side}
                data-hidden={placed[i.key] ? undefined : ""}
                style={{ left: x(i.pos) }}
                aria-hidden="true"
              >
                <span className="hd-era__title">{nameOf(i.s)}</span>
                <span className="hd-era__dot" />
                <span className="hd-era__year">{i.s.year}</span>
              </div>
            );
          })}
        </div>
        <span className="hd-axis__needle" aria-hidden="true" />
        {/* under the needle's year: what that era was. Keyed, so each new era fades in. */}
        {nowEra && ABOUT[nowEra.s.path] && (
          <p key={nowEra.s.path} className="hd-axis__about" aria-hidden="true">
            {ABOUT[nowEra.s.path]}
          </p>
        )}
      </div>
      <p className="hd-sr" aria-live="polite">
        {nowEra ? `${nowEra.s.year}, ${nowEra.s.title}. ${ABOUT[nowEra.s.path] ?? ""}` : ""}
      </p>
      {touch ? (
        // Phones: in the lock screen slide's place, ← and → at its ends, travel over ←, the how-to
        // line beside travel. No keys on a phone, so the keys become discs of clear glass that bend
        // the field behind them (`live`: it moves, so they read it every frame while they show).
        // `dark`: their glass's look on this dark page.
        <div className="hd-dock dark">
          <Hint ref={hint} hidden={disabled} copy={hintCopy} />
          <GlassButton
            size="lg"
            live={!disabled}
            tint={KEY_TINT}
            className={`${KEY} hd-key--travel`}
            data-hidden={disabled ? "" : undefined}
            disabled={disabled}
            aria-label={nowEra ? `Travel to ${nowEra.s.title}, ${nowEra.s.year}` : "Travel to the era at the needle"}
            onClick={travelHere}
          >
            {/* a screen: the trip lands on the era's page, through the Mac's */}
            <Icon>
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <path d="M12 17v4" />
              <path d="M8 21h8" />
            </Icon>
          </GlassButton>
          <GlassButton
            size="lg"
            live={!disabled}
            tint={KEY_TINT}
            className={`${KEY} hd-key--prev`}
            data-hidden={disabled ? "" : undefined}
            disabled={disabled}
            aria-label="Previous era"
            onClick={() => step(-1)}
          >
            <Icon>
              <path d="m12 19-7-7 7-7" />
              <path d="M19 12H5" />
            </Icon>
          </GlassButton>
          <GlassButton
            size="lg"
            live={!disabled}
            tint={KEY_TINT}
            className={`${KEY} hd-key--next`}
            data-hidden={disabled ? "" : undefined}
            disabled={disabled}
            aria-label="Next era"
            onClick={() => step(1)}
          >
            <Icon>
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </Icon>
          </GlassButton>
        </div>
      ) : (
        <Hint ref={hint} hidden={disabled} copy={hintCopy} />
      )}
    </>
  );
});

/**
 * A key on the phone: a 48px disc of clear glass, the size of the lock screen's thumb. Disabled, it is
 * hidden (home.css), so the glass's own dimming never shows.
 */
const KEY = "hd-key w-12 !px-0 [&_svg]:!size-5";
/** How much of the glass's dark tint covers the field it bends (the kit's default, 0.6, hides the dots). */
const KEY_TINT = 0.2;

/** How to use it. Sentence case in the source; the CSS sets it in capitals. A phone has no keys, so it gets its own copy. */
export const HINT = {
  keys: ["Drag, scroll or use the arrow keys", "Click or Enter to travel"],
  touch: ["Drag to move", "Tap an era to travel"],
};

const Hint = forwardRef(function Hint({ hidden, copy }, ref) {
  return (
    <p ref={ref} className="hd-hint" data-hidden={hidden ? "" : undefined}>
      <span className="hd-hint__keys">
        <span>{copy.keys[0]}</span>
        <span>{copy.keys[1]}</span>
      </span>
      <span className="hd-hint__touch">
        <span>{copy.touch[0]}</span>
        <span>{copy.touch[1]}</span>
      </span>
    </p>
  );
});

/** 22px line icon on a 24 grid, 2px round strokes. */
function Icon({ children }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export default Axis;
