"use client";

import Link from "next/link";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { FIRST_YEAR, LAST_YEAR, SPAN, STATIONS, nearestStation } from "./stations";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
const STATION_YEARS = new Set(STATIONS.map((s) => s.year));
const MIN = Math.min(...STATION_YEARS);
const MAX = Math.max(...STATION_YEARS);
/**
 * How the ruler moves when the parent is not driving it. A drag let go short of halfway springs back:
 * a short ease-out that continues the hand's motion. Back and Forward carry it four years across the
 * screen: an in-out move, a little longer for the longer travel.
 */
const MOVES = {
  release: "transform 300ms cubic-bezier(0.32, 0.72, 0, 1)",
  glide: "transform 450ms cubic-bezier(0.65, 0, 0.35, 1)",
};

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const modified = (e) => e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
const at = (year) => `calc(${year - FIRST_YEAR} * var(--tt-ppy))`;

/** Past the first or last station the ruler resists, then gives a little. */
function rubber(year) {
  const lo = MIN - 0.35;
  const hi = MAX + 0.35;
  if (year < lo) return lo - (lo - year) * 0.3;
  if (year > hi) return hi + (year - hi) * 0.3;
  return year;
}

/**
 * The time axis: a ruler that slides under a fixed needle at the center of the screen. Going back in
 * time it slides right, like everything else on screen. Each era is a link; the ruler between them
 * can be dragged, and released past halfway it travels to the other era.
 *
 * The parent drives it during a trip through the ref: getYear, setYear (immediate), glideTo.
 */
const TimeAxis = forwardRef(function TimeAxis({ current, driven = false, locked = false, onSelect, onIntent }, ref) {
  const nav = useRef(null);
  const ruler = useRef(null);
  const probe = useRef(null);
  const year = useRef(current?.year ?? MAX);
  const ppy = useRef(0);
  const drag = useRef(null);
  const [initialYear] = useState(() => current?.year ?? MAX);
  const [scrubYear, setScrubYear] = useState(null);

  /** Moves the ruler to year `y`: at once, or with one of MOVES. */
  const place = useCallback((y, move = null) => {
    year.current = y;
    const el = ruler.current;
    if (!el || !ppy.current) return;
    el.style.transition = move && !reducedMotion() ? MOVES[move] : "none";
    el.style.transform = `translate3d(${(FIRST_YEAR - y) * ppy.current}px, 0, 0)`;
  }, []);

  // Pixels per year come from the stylesheet, so the server render and the client agree.
  useIsomorphicLayoutEffect(() => {
    const measure = () => {
      ppy.current = probe.current?.getBoundingClientRect().width || 0;
      place(year.current);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [place]);

  useImperativeHandle(ref, () => ({ getYear: () => year.current, setYear: (y) => place(y), glideTo: (y) => place(y, "glide") }), [place]);

  // Back, Forward, or any move the parent is not driving: glide to the new era.
  useEffect(() => {
    if (driven || !current || Math.abs(year.current - current.year) < 0.001) return;
    place(current.year, "glide");
  }, [current, driven, place]);

  const select = useCallback(
    (station, options) => {
      if (!station || station.path === current?.path || locked || !onSelect) return false;
      return onSelect(station, options) !== false;
    },
    [current, locked, onSelect],
  );

  const onPointerDown = (e) => {
    if (locked || !onSelect || e.button !== 0) return;
    onIntent?.();
    drag.current = { id: e.pointerId, x: e.clientX, start: year.current, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 5) return;
    d.moved = true;
    const y = rubber(d.start - dx / ppy.current);
    place(y);
    setScrubYear(Math.round(y));
  };

  const onPointerUp = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setScrubYear(null);
    if (!d.moved) {
      // A tap on the ruler goes to the era nearest the year that was tapped.
      const box = nav.current.getBoundingClientRect();
      const tapped = year.current + (e.clientX - (box.left + box.width / 2)) / ppy.current;
      select(nearestStation(tapped));
      return;
    }
    const target = nearestStation(year.current);
    if (!select(target, { startYear: year.current }) && current) place(current.year, "release");
  };

  const onPointerCancel = () => {
    if (!drag.current) return;
    drag.current = null;
    setScrubYear(null);
    if (current) place(current.year, "release");
  };

  return (
    <>
      <nav ref={nav} className="tt-axis" aria-label="Timeline" style={{ "--tt-span": SPAN }} data-locked={locked ? "" : undefined}>
        <span ref={probe} className="tt-axis__probe" aria-hidden="true" />
        <div
          ref={ruler}
          className="tt-axis__ruler"
          style={{ transform: `translate3d(calc(${FIRST_YEAR - initialYear} * var(--tt-ppy)), 0, 0)` }}
        >
          <div className="tt-axis__scale" aria-hidden="true">
            <span className="tt-axis__base" style={{ width: at(LAST_YEAR) }} />
            {YEARS.map((y) => (
              <span key={y} className="tt-axis__year" style={{ left: at(y) }}>
                {!STATION_YEARS.has(y) && <span className="tt-axis__label">{y}</span>}
              </span>
            ))}
          </div>

          <div
            className="tt-axis__grip"
            // Just past the two eras, so it never reaches under the room's sidebar on narrow screens.
            style={{ left: at(MIN - 0.4), width: `calc(${MAX - MIN + 0.8} * var(--tt-ppy))` }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onPointerEnter={onIntent}
            aria-hidden="true"
          />

          <ol className="tt-axis__stations">
            {STATIONS.map((station) => {
              const isCurrent = station.path === current?.path;
              const side = isCurrent ? "now" : station.year < (current?.year ?? MAX) ? "past" : "future";
              return (
                <li key={station.path} className="tt-station" data-side={side} style={{ left: at(station.year) }}>
                  <Link
                    href={station.path}
                    className="tt-station__link"
                    aria-current={isCurrent ? "page" : undefined}
                    aria-label={`${station.year}, ${station.title}`}
                    onPointerEnter={onIntent}
                    onFocus={onIntent}
                    onClick={(e) => {
                      if (modified(e) || !onSelect) return;
                      e.preventDefault();
                      select(station);
                    }}
                  >
                    <span className="tt-station__title" aria-hidden="true">
                      <span className="tt-station__arrow">{side === "past" ? "←" : "→"}</span>
                      <span className="tt-station__full">{station.title}</span>
                      <span className="tt-station__short">{station.short}</span>
                    </span>
                    <span className="tt-station__dot" aria-hidden="true" />
                    <span className="tt-station__year" aria-hidden="true">
                      <span className="tt-station__arrow tt-station__arrow--year">{side === "past" ? "←" : "→"}</span>
                      {station.year}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      </nav>
      {/* Outside the nav: the nav blends with the page under it, the needle keeps its orange. */}
      <span className="tt-axis-needle" aria-hidden="true" />
      {scrubYear != null && (
        <span className="tt-axis-readout" aria-hidden="true">
          {scrubYear}
        </span>
      )}
    </>
  );
});

export default TimeAxis;
