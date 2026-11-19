"use client";
// PROTOTYPE — the homepage's time axis: the real axis's eras and look, centred on the screen, endless.
// Drag anywhere (or scroll) to slide it under the needle; let go and it coasts, then springs onto an
// era. Tap an era to travel there. Positions are in "axis years"; in loop mode the eras repeat.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { STATIONS } from "@/app/components/time-travel/stations";

const ERAS = STATIONS.filter((s) => !s.range);
const MIN = Math.min(...ERAS.map((s) => s.year));
const MAX = Math.max(...ERAS.map((s) => s.year));
const ERA_YEARS = new Set(ERAS.map((s) => s.year));

export const AXIS = {
  mode: { value: "loop", options: { loop: "loop", endless: "endless" }, label: "ends" },
  gap: { value: 2, min: 1, max: 8, step: 1, label: "loop gap (yrs)" },
  yearPx: { value: 160, min: 60, max: 360, step: 1, label: "year (px)" },
  size: { value: 1.2, min: 0.8, max: 2, step: 0.05, label: "size" },
  friction: { value: 350, min: 80, max: 1500, step: 10, label: "coast (ms)" },
  snap: { value: "era", options: { era: "era", year: "year", off: "off" }, label: "snap to" },
  stiffness: { value: 140, min: 20, max: 500, step: 5, label: "snap spring" },
  follow: { value: true, label: "flies with cam" },
};

const mod = (a, n) => ((a % n) + n) % n;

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
const NAMES = new Map(ERAS.map((s) => [s.path, { title: camel(s.title), short: camel(s.short) }]));
const nameOf = (s, full) => NAMES.get(s.path)[full ? "title" : "short"];

/** JetBrains Mono at 13px: every glyph advances 0.6em, plus the title's padding. */
const textWidth = (text) => 4 + [...text].length * 13 * 0.6;
const OFFSET = 10, ARROW = 15, GAP = 8;

/** Era instances with a position in [lo, hi]. */
function instancesIn(lo, hi, mode, period) {
  const out = [];
  if (mode === "endless") {
    for (const s of ERAS) if (s.year >= lo && s.year <= hi) out.push({ key: s.path, pos: s.year, s });
    return out;
  }
  const k0 = Math.floor((lo - MAX) / period);
  const k1 = Math.ceil((hi - MIN) / period);
  for (let k = k0; k <= k1; k++) {
    for (const s of ERAS) {
      const pos = s.year + k * period;
      if (pos >= lo && pos <= hi) out.push({ key: `${s.path}@${k}`, pos, s });
    }
  }
  return out;
}

function nearest(pos, mode, period) {
  const pool = mode === "endless" ? ERAS.map((s) => ({ key: s.path, pos: s.year, s })) : instancesIn(pos - period, pos + period, mode, period);
  return pool.reduce((best, i) => (Math.abs(i.pos - pos) < Math.abs(best.pos - pos) ? i : best), pool[0]);
}

/** The real axis's title rule, around whichever era sits at the needle: titles read toward it, else away, else hide. */
function placeTitles(instances, now, ref, ppy) {
  const dirs = {};
  const x = (i) => (i.pos - ref) * ppy;
  const others = instances.filter((i) => i !== now);
  const future = others.filter((i) => i.pos > ref).sort((a, b) => a.pos - b.pos);
  const past = others.filter((i) => i.pos < ref).sort((a, b) => b.pos - a.pos);

  let tight = false;
  let edge = 0;
  if (now) {
    tight = !!future[0] && textWidth(nameOf(now.s, true)) + GAP > x(future[0]);
    edge = OFFSET + textWidth(nameOf(now.s, !tight));
  }
  for (const i of future) {
    const w = textWidth(nameOf(i.s));
    const at = x(i);
    if (at - OFFSET - w >= edge + GAP) [dirs[i.key], edge] = ["in", at + 5];
    else if (at + OFFSET >= edge + GAP) [dirs[i.key], edge] = ["out", at + OFFSET + w + ARROW];
    else dirs[i.key] = "none";
  }
  edge = 0;
  for (const i of past) {
    const w = textWidth(nameOf(i.s));
    const at = x(i);
    if (at + OFFSET + w <= edge - GAP) [dirs[i.key], edge] = ["in", at - 5];
    else if (at - OFFSET <= edge - GAP) [dirs[i.key], edge] = ["out", at - OFFSET - w - ARROW];
    else dirs[i.key] = "none";
  }
  return { dirs, tight };
}

const Axis = forwardRef(function Axis({ knobs, start = MAX, disabled = false, onTravel, onTap }, ref) {
  const root = useRef(null);
  const track = useRef(null);
  const period = MAX - MIN + knobs.gap;
  const ppy = knobs.yearPx;
  const k = useRef(knobs);
  k.current = knobs;

  const m = useRef({ pos: start, vel: 0, target: null, then: null, drag: null, samples: [], wheelAt: 0 });
  const [view, setView] = useState(() => ({ anchor: Math.round(start), now: nearest(start, knobs.mode, period)?.key }));
  const viewRef = useRef(view);
  viewRef.current = view;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const scale = () => k.current.size;
  const halfYears = () => Math.ceil(window.innerWidth / 2 / (ppy * scale())) + 2;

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
        el.style.transform = `translateY(-50%) scale(${(k.current.follow ? zoom : 1) * scale()})`;
        el.style.opacity = String(opacity);
      },
      getNow: () => nearest(m.current.pos, k.current.mode, MAX - MIN + k.current.gap),
    }),
    [],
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
          const c = 2 * Math.sqrt(stiffness); // critically damped: no overshoot
          for (let i = 0; i < 4; i++) {
            const h = dt / 4;
            s.vel += (stiffness * (s.target - s.pos) - c * s.vel) * h;
            s.pos += s.vel * h;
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
      if (track.current) track.current.style.transform = `translate3d(${(anchor - s.pos) * ppy}px, 0, 0)`;
      const v = viewRef.current;
      if (v.anchor !== anchor || v.now !== nowKey) setView({ anchor, now: nowKey });
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [ppy, snapTarget]);

  // Drag anywhere on the page (not on harness chrome). A press that never moves is a tap.
  useEffect(() => {
    const surface = root.current?.parentElement;
    if (!surface) return;
    const chrome = (t) => t.closest?.(".proto-picker, .proto-rail, .proto-toast, [class*='leva-']");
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
          if (inst) onTravel?.(inst, glideTo);
        } else if (d.onAxis) {
          const box = root.current.getBoundingClientRect();
          const tapped = s.pos + (e.clientX - (box.left + box.width / 2)) / (ppy * scale());
          glideTo(nearest(tapped, k.current.mode, MAX - MIN + k.current.gap).pos);
        } else onTap?.();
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
  }, [ppy, glideTo, snapTarget, onTravel, onTap]);

  const onKeyDown = (e) => {
    if (disabled || e.metaKey || e.ctrlKey || e.altKey) return;
    const s = m.current;
    const { mode, gap } = k.current;
    const per = MAX - MIN + gap;
    const base = s.target ?? s.pos;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation(); // the picker's arrows stay off while the axis has focus
      const dir = e.key === "ArrowRight" ? 1 : -1;
      const pool = mode === "endless" ? ERAS.map((x) => ({ pos: x.year })) : instancesIn(base - per, base + per, mode, per);
      const next = pool
        .filter((i) => (dir > 0 ? i.pos > base + 0.01 : i.pos < base - 0.01))
        .sort((a, b) => (a.pos - b.pos) * dir)[0];
      if (next) glideTo(next.pos);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      const n = nearest(base, mode, per);
      if (n) onTravel?.(n, glideTo);
    }
  };

  // What to draw: the years and eras within reach of the screen, laid out around the needle's era.
  const { anchor, now } = view;
  const { ticks, eras, placed, nowEra } = useMemo(() => {
    const half = typeof window === "undefined" ? 12 : halfYears();
    const lo = anchor - half;
    const hi = anchor + half;
    const ticks = [];
    for (let y = lo; y <= hi; y++) {
      const real = knobs.mode === "endless" ? y : MIN + mod(y - MIN, period);
      ticks.push({ y, real, era: ERA_YEARS.has(real) });
    }
    const eras = instancesIn(lo, hi, knobs.mode, period);
    const nowEra = eras.find((i) => i.key === now) ?? null;
    const placed = placeTitles(eras, nowEra, nowEra ? nowEra.pos : m.current.pos, ppy);
    return { ticks, eras, placed, nowEra };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor, now, knobs.mode, knobs.gap, knobs.yearPx, knobs.size]);

  const x = (pos) => `${(pos - anchor) * ppy}px`;
  const lo = ticks[0]?.y ?? anchor;
  const hi = ticks[ticks.length - 1]?.y ?? anchor;

  return (
    <>
      <div
        ref={root}
        className="hd-axis"
        role="group"
        aria-roledescription="timeline"
        aria-label="Timeline. Drag, or use the arrow keys, to move between eras; Enter travels."
        tabIndex={disabled ? -1 : 0}
        onKeyDown={onKeyDown}
        style={{ "--hd-ppy": `${ppy}px`, transform: `translateY(-50%) scale(${knobs.size})` }}
      >
        <div ref={track} className="hd-axis__track">
          <span className="hd-axis__base" style={{ left: x(lo), width: `${(hi - lo) * ppy}px` }} />
          {ticks.map((t) => (
            <span key={t.y} className="hd-axis__year" style={{ left: x(t.y) }} aria-hidden="true">
              {!t.era && <span className="hd-axis__label">{t.real}</span>}
            </span>
          ))}
          {eras.map((i) => {
            const side = i.key === now ? "now" : nowEra ? (i.pos < nowEra.pos ? "past" : "future") : i.pos < m.current.pos ? "past" : "future";
            return (
              <div
                key={i.key}
                className="hd-era"
                data-era={i.key}
                data-side={side}
                data-dir={placed.dirs[i.key]}
                style={{ left: x(i.pos) }}
                aria-hidden="true"
              >
                <span className="hd-era__title">
                  <span className="hd-era__arrow">{side === "past" ? "←" : "→"}</span>
                  {nameOf(i.s, side === "now" && !placed.tight)}
                </span>
                <span className="hd-era__dot" />
                <span className="hd-era__year">{i.s.year}</span>
              </div>
            );
          })}
        </div>
        <span className="hd-axis__needle" aria-hidden="true" />
      </div>
      <p className="hd-sr" aria-live="polite">
        {nowEra ? `${nowEra.s.year}, ${nowEra.s.title}` : ""}
      </p>
    </>
  );
});

export default Axis;
