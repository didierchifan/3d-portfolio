"use client";

import Link from "next/link";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MARK_EVENT } from "./ready";
import { FIRST_YEAR, LAST_YEAR, SPAN, STATIONS, nearestStation } from "./stations";
import { placeTitles, rangeFits } from "./titles";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
/** Years an era names in bold (a year era's own, a range's two ends); the ruler leaves them unlabelled. */
const POINT_YEARS = new Set(STATIONS.filter((s) => !s.range).map((s) => s.year));
const STATION_YEARS = new Set(STATIONS.flatMap((s) => s.range ?? [s.year]));
/** Whether any era spans years: only then does the axis grow a lane for dimension lines. */
const HAS_RANGES = STATIONS.some((s) => s.range);
const MIN = Math.min(...STATIONS.map((s) => s.year));
const MAX = Math.max(...STATIONS.map((s) => s.year));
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
const years = (n) => `calc(${n} * var(--tt-ppy))`;

/**
 * A range of years drawn as an architect dimensions a length: a dimension line from the first year to
 * the last, a short extension line and a 45° tick at each end, and the era's name written into a break
 * in the line. It has a lane of its own above the year eras' titles, so eras inside it keep theirs.
 *
 * The current range is drawn twice: its name in the nav (which blends), its line in orange on the
 * overlay. Each copy keeps the other's part as invisible space, so the two breaks line up.
 */
function Dimension({ left, width, station, side, overlay = false }) {
  return (
    <span
      className="tt-measure"
      data-now={side === "now" ? "" : undefined}
      data-overlay={overlay ? "" : undefined}
      data-full={rangeFits(station) ? "" : undefined}
      style={{ left, width }}
      aria-hidden="true"
    >
      <i className="tt-measure__ext" />
      <i className="tt-measure__tick" />
      <i className="tt-measure__line" />
      <span className="tt-measure__text">
        {side === "past" && <span className="tt-measure__arrow">←</span>}
        <span className="tt-measure__full">{station.title}</span>
        <span className="tt-measure__short">{station.short}</span>
        {side === "future" && <span className="tt-measure__arrow">→</span>}
      </span>
      <i className="tt-measure__line tt-measure__line--end" />
      <i className="tt-measure__tick tt-measure__tick--end" />
      <i className="tt-measure__ext tt-measure__ext--end" />
    </span>
  );
}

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
  const overlay = useRef(null);
  const mark = useRef(null);
  const probe = useRef(null);
  const year = useRef(current?.year ?? MAX);
  const ppy = useRef(0);
  const drag = useRef(null);
  const [initialYear] = useState(() => current?.year ?? MAX);
  const [scrubYear, setScrubYear] = useState(null);

  /** Moves the ruler (and its accent copy above the blend) to year `y`: at once, or with one of MOVES. */
  const place = useCallback((y, move = null) => {
    year.current = y;
    if (!ppy.current) return;
    for (const el of [ruler.current, overlay.current]) {
      if (!el) continue;
      el.style.transition = move && !reducedMotion() ? MOVES[move] : "none";
      el.style.transform = `translate3d(${(FIRST_YEAR - y) * ppy.current}px, 0, 0)`;
    }
  }, []);

  // A range page points at a moment inside its range; the mark shows only while a range is current.
  const range = current?.range ?? null;
  const rangeRef = useRef(range);
  rangeRef.current = range;
  useEffect(() => {
    const onMark = (e) => {
      const el = mark.current;
      if (!el) return;
      const y = e.detail?.year;
      const show = y != null && !!rangeRef.current;
      el.hidden = !show;
      if (show) el.style.left = at(y);
    };
    window.addEventListener(MARK_EVENT, onMark);
    return () => window.removeEventListener(MARK_EVENT, onMark);
  }, []);
  useEffect(() => {
    if (!range && mark.current) mark.current.hidden = true;
  }, [range]);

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

  const rulerAt = { transform: `translate3d(calc(${FIRST_YEAR - initialYear} * var(--tt-ppy)), 0, 0)` };
  // On a range era the needle steps aside for the range's own orange line, until the ruler moves.
  const needleAside = !!range && !driven && scrubYear == null;
  const titles = useMemo(() => placeTitles(current), [current]);

  return (
    <>
      <nav
        ref={nav}
        className="tt-axis"
        aria-label="Timeline"
        style={{ "--tt-span": SPAN }}
        data-locked={locked ? "" : undefined}
        data-ranges={HAS_RANGES ? "" : undefined}
      >
        <span ref={probe} className="tt-axis__probe" aria-hidden="true" />
        <div ref={ruler} className="tt-axis__ruler" style={rulerAt}>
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
              const [a, b] = station.range ?? [];
              const rel = (y) => years(y - station.year);
              return (
                <li
                  key={station.path}
                  className="tt-station"
                  data-side={side}
                  data-range={station.range ? "" : undefined}
                  data-dir={titles.dirs[station.path]}
                  data-tight={isCurrent && titles.tight ? "" : undefined}
                  style={{ left: at(station.year) }}
                >
                  <Link
                    href={station.path}
                    className="tt-station__link"
                    aria-current={isCurrent ? "page" : undefined}
                    aria-label={`${station.range ? `${a} to ${b}` : station.year}, ${station.title}`}
                    onPointerEnter={onIntent}
                    onFocus={onIntent}
                    onClick={(e) => {
                      if (modified(e) || !onSelect) return;
                      e.preventDefault();
                      select(station);
                    }}
                  >
                    {station.range ? (
                      <>
                        <Dimension left={rel(a)} width={years(b - a)} station={station} side={side} />
                        <span className="tt-station__year" style={{ left: rel(a) }} aria-hidden="true">
                          <span className="tt-station__arrow tt-station__arrow--year">{side === "past" ? "←" : "→"}</span>
                          {a}
                        </span>
                        {/* An end shared with a year era keeps that era's label. */}
                        {!POINT_YEARS.has(b) && (
                          <span className="tt-station__year" style={{ left: rel(b) }} aria-hidden="true">
                            {b}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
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
                      </>
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      </nav>
      {/* Outside the nav: the nav blends with the page under it; the needle and a current range keep their orange. */}
      <div className="tt-axis-overlay" style={{ "--tt-span": SPAN }} aria-hidden="true">
        <div ref={overlay} className="tt-axis__ruler" style={rulerAt}>
          {range && <Dimension left={at(range[0])} width={years(range[1] - range[0])} station={current} side="now" overlay />}
          <span ref={mark} className="tt-axis-mark" hidden />
        </div>
      </div>
      <span className="tt-axis-needle" data-aside={needleAside ? "" : undefined} aria-hidden="true" />
      {scrubYear != null && (
        <span className="tt-axis-readout" aria-hidden="true">
          {scrubYear}
        </span>
      )}
    </>
  );
});

export default TimeAxis;
