"use client";
// The homepage's menu: a burger in the top right corner that opens into a card listing every era. Each
// one travels there the way a tap on the axis does: the axis brings it under the needle, its disk goes
// into the Mac, the camera dives through the screen and on to the era's page (MacHome's travelTo).
//
// The burger is puya's (github.com/didierchifan/puya, src/components/MobileMenu.tsx), itself
// elite-golf-construction's moved to GSAP, with the same sizes, timings and curves: the pill grows into a
// card, the links fold up one by one, and on close they fade out while the card waits 0.35 s before
// shrinking back. Its glass is this project's LiquidGlass (app/components/liquid-glass) in place of
// puya's SVG filter: clear, bending the field behind it, and darkening into a panel as the card grows,
// as puya's tint does.

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";

import { STATIONS } from "@/app/components/time-travel/stations";
import { camel } from "@/app/components/home/Axis";
import { mono } from "@/app/components/home/font";
import "./menu.css";

gsap.registerPlugin(CustomEase);

// Fetched after the page: until it draws, the card wears its CSS look (menu.css).
const GlassLayer = dynamic(() => import("@/app/components/liquid-glass/glass-layer").then((m) => m.GlassLayer), { ssr: false });

const inOut = CustomEase.create("menuInOut", "0.76,0,0.24,1");
const outCubic = CustomEase.create("menuOutCubic", "0.215,0.61,0.355,1");
// Framer's default easeOut, which the links' opacity fell back to
const fade = CustomEase.create("menuFade", "0,0,0.58,1");

const CLOSED = { width: 56, height: 40, top: 0, right: 0 };
/** The open card is at least puya's width, and wider when an era's name needs it. */
const MIN_WIDTH = 230;
/** How much of the glass's dark tint covers what it bends: puya's --glass-tint, closed, and --panel-tint, open. */
const GLASS_TINT = 0.2;
const PANEL_TINT = 0.6;
/** puya's tint colour, rgb(14, 14, 16). */
const INK = "#0e0e10";
/**
 * Room in the glass's picture of the page. `live` glass reads none of it, but any room at all makes the
 * glass's canvas grow in steps rather than take a new size on every frame the card grows.
 */
const SLACK = { x: 1, y: 1 };
/** The pill's height: the open card keeps its rim, bend and shadow (a 340px card shaded as one would be heavy). */
const REST_HEIGHT = 40;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// puya's icons: a 20px grid, 1.75 strokes, round joins
function Icon({ children }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}
const MenuIcon = () => (
  <Icon>
    <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
  </Icon>
);
const CloseIcon = () => (
  <Icon>
    <path d="m5 5 10 10M15 5 5 15" />
  </Icon>
);

/** The icon twice, the second rolled in from below on hover (menu.css). */
function PerspectiveText({ children }) {
  return (
    <span className="mac-menu__perspective">
      <span>{children}</span>
      <span>{children}</span>
    </span>
  );
}

/**
 * @param hidden    out of the way (a dive, the phone's lock screen): it closes and fades
 * @param current   the path of the era in the Mac, marked in the list
 * @param onTravel  (station) => void, a link pressed
 */
export default function Menu({ hidden = false, current = null, onTravel }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef(null);
  const menu = useRef(null);
  const panel = useRef(null);
  const linkList = useRef(null);
  const slider = useRef(null);
  const button = useRef(null);
  // the links are on screen: entering, open, or still fading out
  const shown = useRef(false);
  // Read by the glass on every frame it draws: the card's tween writes the tint into it (dark glass takes
  // `dark.tint` in place of its `tint`), so it darkens frame by frame without a render.
  const optics = useRef({ tintColor: INK, dark: { tint: GLASS_TINT } });
  // the card's running tween, and the glass's engine to play it on (once the glass has loaded)
  const card = useRef(null);
  const engine = useRef(null);

  // Hidden, the glass stops reading the page every frame, once it has faded (switching rebuilds the glass).
  const [live, setLive] = useState(!hidden);
  useEffect(() => {
    if (!hidden) {
      setLive(true);
      return;
    }
    setOpen(false);
    const t = setTimeout(() => setLive(false), 250);
    return () => clearTimeout(t);
  }, [hidden]);

  useEffect(() => {
    let on = true;
    import("@/app/components/liquid-glass/engine").then((m) => {
      if (on) engine.current = m.getGlassEngine();
    });
    // a trip leaves the page while the links may still be fading
    const moving = [slider.current, ...linkList.current.children];
    return () => {
      on = false;
      card.current?.kill();
      gsap.killTweensOf(moving);
    };
  }, []);

  /**
   * Tweens the card to `box` and the glass to `tint`, after `delay`. It plays on the glass's own frames
   * (engine.drive): the glass measures the card and draws it after the tween has moved it, on the same
   * frame, so the two never part. Without the glass (no WebGL2, or not loaded yet) GSAP plays it.
   */
  const moveCard = (box, tint, duration, delay) => {
    card.current?.kill();
    card.current = null;
    const el = menu.current;
    const tl = gsap
      .timeline({ paused: true })
      .to(el, { ...box, duration, ease: inOut }, delay)
      .to(optics.current.dark, { tint, duration, ease: inOut }, delay);
    const measure = () => el.dispatchEvent(new Event("glass-measure"));
    const g = engine.current;
    if (!duration || !g) {
      tl.eventCallback("onUpdate", measure);
      if (duration) {
        tl.play();
        card.current = tl;
      } else tl.progress(1);
      return;
    }
    let t = 0;
    let dead = false;
    const stop = g.drive((dt) => {
      if (dead) return false;
      t = Math.min(t + dt, tl.duration());
      tl.time(t);
      measure();
      return t < tl.duration();
    });
    card.current = {
      kill: () => {
        dead = true;
        stop();
        tl.kill();
      },
    };
  };

  useLayoutEffect(() => {
    const k = reducedMotion() ? 0 : 1;
    const links = gsap.utils.toArray(linkList.current.children);

    gsap.to(slider.current, { yPercent: open ? -100 : 0, duration: 0.3 * k, ease: inOut, overwrite: true });

    if (open) {
      // The card grows out of the pill by half the pill's own margin, up and to the right. That leaves
      // the card as far from the screen's edges as the pill sits inside it.
      const pill = root.current.getBoundingClientRect();
      const screen = document.documentElement.clientWidth;
      const fromTop = pill.top;
      const fromRight = screen - pill.right;
      const shift = Math.min(fromTop, fromRight) / 2;
      const margin = fromTop - shift;
      // as tall as its content, scrolling only when the screen is shorter; as wide as its longest name
      const { paddingTop, paddingBottom, paddingLeft, paddingRight } = getComputedStyle(panel.current);
      const height = parseFloat(paddingTop) + linkList.current.offsetHeight + parseFloat(paddingBottom);
      const longest = Math.max(...links.map((li) => li.firstElementChild.offsetWidth));
      const width = Math.max(MIN_WIDTH, Math.ceil(parseFloat(paddingLeft) + longest + parseFloat(paddingRight)));
      moveCard(
        {
          width: Math.min(width, pill.right + shift - margin),
          height: Math.min(height, window.innerHeight - 2 * margin),
          top: -shift,
          right: -shift,
        },
        PANEL_TINT,
        0.75 * k,
        0,
      );
      gsap.killTweensOf(links);
      if (!shown.current) {
        gsap.set(links, { opacity: 0, rotationX: 90, y: 80, x: -20 });
        gsap.set(panel.current, { visibility: "visible" });
        shown.current = true;
      }
      links.forEach((el, i) => {
        const delay = (0.5 + i * 0.1) * k;
        gsap.to(el, { rotationX: 0, y: 0, x: 0, duration: 0.65 * k, delay, ease: outCubic });
        gsap.to(el, { opacity: 1, duration: 0.35 * k, delay, ease: fade });
      });
    } else {
      moveCard(CLOSED, GLASS_TINT, 0.75 * k, 0.35 * k);
      if (!shown.current) return;
      // as with AnimatePresence, a link still folding up keeps folding while it fades
      gsap.killTweensOf(links, "opacity");
      gsap.to(links, {
        opacity: 0,
        duration: 0.5 * k,
        ease: inOut,
        onComplete: () => {
          gsap.set(panel.current, { visibility: "hidden" });
          shown.current = false;
        },
      });
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      if (root.current?.contains(document.activeElement)) button.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const go = (e, station) => {
    // a new tab or window is the browser's to open
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setOpen(false);
    onTravel?.(station);
  };

  return (
    // data-ui: React passes its presses up to MacHome through the portal, and a press here isn't the Mac's
    <nav className={`mac-menu ${mono.variable}`} aria-label="Projects" data-hidden={hidden || undefined} data-ui="">
      {/* Enter and Space travel to the needle's era, page-wide (Axis.jsx): in here they press the button or the link. */}
      <div
        ref={root}
        className="mac-menu__root"
        data-open={open || undefined}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") e.stopPropagation();
        }}
      >
        {open && <div className="mac-menu__backdrop" onClick={() => setOpen(false)} />}

        {/* pill and card share the 20px corners, so the glass stretches as the card grows */}
        <div ref={menu} className="mac-menu__card" data-glass-host="">
          <GlassLayer live={live} swell={false} slack={SLACK} restHeight={REST_HEIGHT} optics={optics.current} />
          <div ref={panel} id={panelId} className="mac-menu__panel">
            <ul ref={linkList} className="mac-menu__links">
              {STATIONS.map((s) => (
                <li key={s.path}>
                  <a className="mac-menu__link" href={s.path} aria-current={current === s.path ? "true" : undefined} onClick={(e) => go(e, s)}>
                    <span className="mac-menu__year">{s.label}</span>
                    {/* the axis's names, camelCased; screen readers get the real one */}
                    <span className="mac-menu__name" aria-hidden="true">
                      {camel(s.short)}
                    </span>
                    <span className="sr-only">{s.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* data-glass-skip: over the glass, not behind it. Pictured, its white lines came back bent at the
            card's rim, split into orange fringes. */}
        <button
          ref={button}
          type="button"
          className="mac-menu__button"
          aria-expanded={open}
          aria-controls={panelId}
          data-glass-skip=""
          onClick={() => setOpen((o) => !o)}
        >
          <span className="sr-only">Projects</span>
          <span ref={slider} className="mac-menu__slider" aria-hidden="true">
            <span className="mac-menu__face">
              <PerspectiveText>
                <MenuIcon />
              </PerspectiveText>
            </span>
            <span className="mac-menu__face">
              <PerspectiveText>
                <CloseIcon />
              </PerspectiveText>
            </span>
          </span>
        </button>
      </div>
    </nav>
  );
}
