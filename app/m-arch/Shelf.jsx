"use client";

import gsap from "gsap";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Book from "./Book";
import { prefersReducedMotion } from "./book/page-turn";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Peecho's checkout for the printed edition. */
const PRINT_URL =
  "https://www.peecho.com/configurator/checkout?publicationId=1044272&offeringId=3581823&orderId=3581823-7e000514-f051-47f7-962a-6d19fb2dd6c8";

function Chevron({ flip = false, size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TiltHint() {
  return (
    <p className="arch-tilt">
      <svg className="arch-tilt__icon" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <g className="arch-tilt__phone">
          <rect x="7" y="2.75" width="10" height="18.5" rx="2.25" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10.75 18h2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      </svg>
      Turn your phone sideways to see the spreads larger.
    </p>
  );
}

/**
 * One screen, one open album in the middle of it. The albums sit side by side on a shelf: a tab, or
 * reading past the back cover, slides the next one in. Each album keeps the spread it was left on.
 */
export default function Shelf({ albums }) {
  const count = albums.length;
  const [active, setActive] = useState(0);
  const [spreads, setSpreads] = useState(() => albums.map(() => 0));
  const activeRef = useRef(0);
  const apis = useRef([]);
  const slides = useRef([]);
  const tabs = useRef([]);
  const tablist = useRef(null);
  const pill = useRef(null);
  const switching = useRef(null);

  const placePill = useCallback((animate) => {
    const tab = tabs.current[activeRef.current];
    if (!tab || !pill.current) return;
    gsap.to(pill.current, {
      x: tab.offsetLeft,
      width: tab.offsetWidth,
      // An indicator moving on screen: in-out, 300ms.
      duration: animate && !prefersReducedMotion() ? 0.3 : 0,
      ease: "power3.inOut",
      overwrite: true,
    });
  }, []);

  // The open album in place, the others waiting off to the right; the tab pill under the open one.
  useIsomorphicLayoutEffect(() => {
    slides.current.forEach((slide, i) => gsap.set(slide, { x: 0, xPercent: i === activeRef.current ? 0 : 100, scale: 1 }));
    placePill(false);
    const list = tablist.current;
    list.setAttribute("data-pill", "");
    const observer = new ResizeObserver(() => placePill(false));
    observer.observe(list);
    return () => {
      observer.disconnect();
      switching.current?.kill();
      gsap.killTweensOf(pill.current);
    };
  }, [placePill]);

  useEffect(() => {
    slides.current.forEach((slide, i) => (slide.inert = i !== active));
  }, [active]);

  /** Slides album `next` in. `direction` 1 brings it from the right, -1 from the left. */
  const show = useCallback(
    (next, { direction, focusBook = false } = {}) => {
      const from = activeRef.current;
      if (next === from || next < 0 || next >= count) return;
      const dir = direction ?? (next > from ? 1 : -1);
      const outgoing = slides.current[from];
      const incoming = slides.current[next];
      const hadFocus = outgoing.contains(document.activeElement);
      activeRef.current = next;
      setActive(next);
      outgoing.inert = true;
      incoming.inert = false;
      placePill(true);

      switching.current?.kill();
      // An album already on its way out turns back from where it is; one off screen enters from `dir`.
      if (Math.abs(gsap.getProperty(incoming, "xPercent")) > 99) gsap.set(incoming, { xPercent: dir * 100, scale: 0.84 });
      switching.current = gsap
        .timeline({
          // Two full-screen albums trading places: longer travel than UI, so 650ms, still in-out.
          defaults: { duration: prefersReducedMotion() ? 0 : 0.65, ease: "power3.inOut" },
          // Keyboard readers carry on in the new album once it has arrived.
          onComplete: () => (focusBook || hadFocus) && incoming.querySelector(".arch-book")?.focus({ preventScroll: true }),
        })
        .to(outgoing, { xPercent: -dir * 100, scale: 0.84 }, 0)
        .to(incoming, { xPercent: 0, scale: 1 }, 0);
    },
    [count, placePill],
  );

  /** While an album slides in, page turns wait, so held or repeated keys do not leaf through it on arrival. */
  const settled = () => !switching.current?.isActive();

  /** Next page; past the back cover, the next album. */
  const next = useCallback(() => {
    const i = activeRef.current;
    const api = apis.current[i];
    if (!api || !settled()) return;
    if (api.turned >= api.count) show((i + 1) % count, { direction: 1 });
    else api.next();
  }, [count, show]);
  const previous = useCallback(() => settled() && apis.current[activeRef.current]?.previous(), []);

  // The arrow keys turn the open album from anywhere on the page. A focused book and the tabs handle
  // their own, and mark the event handled.
  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      if (event.target instanceof Element && event.target.closest('[role="tablist"], input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      if (event.key === "ArrowRight") next();
      else previous();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, previous]);

  // Tabs: the arrow keys, Home, and End move between albums and open them.
  const onTabKey = (event, i) => {
    const target = { ArrowRight: (i + 1) % count, ArrowLeft: (i - 1 + count) % count, Home: 0, End: count - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    tabs.current[target]?.focus();
    show(target);
  };

  const album = albums[active];
  const leaves = album.leaves.length;
  const spread = spreads[active];
  const following = albums[(active + 1) % count];
  const atEnd = spread === leaves;
  const status = spread === 0 ? "Front cover" : atEnd ? "Back cover" : `Spread ${spread} of ${leaves - 1}`;
  const shown = spread === 0 ? "Cover" : atEnd ? "Back" : `${String(spread).padStart(2, "0")} / ${leaves - 1}`;

  return (
    <div className="arch">
      <header className="arch-top">
        <div className="arch-crumbs">
          <Link href="/" className="arch-back" aria-label="Home">
            <Chevron size={16} />
            <span className="arch-back__label">Home</span>
          </Link>
          <span className="arch-crumbs__sep" aria-hidden="true">
            /
          </span>
          <h1 className="arch-heading">Architecture</h1>
        </div>

        <div className="arch-tabs" role="tablist" aria-label="Albums" ref={tablist}>
          <span className="arch-tabs__pill" ref={pill} aria-hidden="true" />
          {albums.map((a, i) => (
            <button
              key={a.id}
              ref={(el) => (tabs.current[i] = el)}
              type="button"
              role="tab"
              id={`${a.id}-tab`}
              aria-selected={i === active}
              aria-controls={`${a.id}-panel`}
              tabIndex={i === active ? 0 : -1}
              className="arch-tab"
              onClick={() => show(i)}
              onKeyDown={(event) => onTabKey(event, i)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- the album's own cover, already optimized */}
              <img className="arch-tab__cover" src={a.cover} alt="" width={24} height={30} decoding="async" />
              <span className="arch-tab__title">{a.title}</span>
              <span className="arch-tab__count">{a.pageCount}</span>
            </button>
          ))}
        </div>

        <p className="arch-help">Drag or tap a page, or use ← →</p>
      </header>

      <main className="arch-shelf">
        {albums.map((a, i) => (
          <div
            key={a.id}
            ref={(el) => (slides.current[i] = el)}
            className="arch-slide"
            role="tabpanel"
            id={`${a.id}-panel`}
            aria-labelledby={`${a.id}-tab`}
            data-active={i === active}
          >
            <Book
              album={a}
              priority={i === 0}
              onReady={(api) => (apis.current[i] = api)}
              onTurn={(n) => setSpreads((all) => all.map((value, k) => (k === i ? n : value)))}
              onEdge={(forward) => forward && i === activeRef.current && show((i + 1) % count, { direction: 1, focusBook: true })}
            />
          </div>
        ))}
      </main>

      <footer className="arch-bottom">
        <TiltHint />
        <div className="arch-controls">
          <button type="button" className="arch-button" onClick={previous} disabled={spread === 0} aria-label="Previous page">
            <Chevron />
          </button>
          <p className="arch-status" aria-live="polite">
            <span aria-hidden="true">{shown}</span>
            <span className="arch-sr">{status}</span>
          </p>
          <button
            type="button"
            className={atEnd ? "arch-button arch-button--album" : "arch-button"}
            onClick={next}
            aria-label={atEnd ? `Open ${following.title}` : "Next page"}
          >
            {atEnd && <span className="arch-button__label">{following.title}</span>}
            <Chevron flip />
          </button>
        </div>
        {/* A new tab, so the album stays open on the spread it was left on. */}
        <a className="arch-order" href={PRINT_URL} target="_blank" rel="noopener">
          Order a fine print copy
          <span className="arch-sr"> (opens in a new tab)</span>
          <svg className="arch-order__icon" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M4.5 9.5 9.5 4.5M5.25 4.5H9.5v4.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      </footer>
    </div>
  );
}
