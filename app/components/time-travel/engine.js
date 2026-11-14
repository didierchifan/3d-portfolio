/**
 * Time travel: the page transition between the eras on the time axis. Loaded on demand, so GSAP stays
 * out of the room's first load.
 *
 * Motion grammar from Codrops' Museum of Motion (johnpolacek/museum-of-motion, MOTION.md), turned on its
 * side to fit a timeline:
 *   - One entrance curve and one exit curve. Exits are quick and clean; entrances overshoot and settle.
 *   - Type is the actor. The year arrives condensed (Archivo's width axis) and widens to rest; on its way
 *     out it squeezes and drops behind a mask.
 *   - The frame stays. The time axis never leaves; only the page performs.
 * And the rule that makes it a time axis:
 *   - Everything moves along one horizontal line, in sync. Going back in time the world slides right,
 *     going forward it slides left. The ruler at the bottom, the leaving page and the cover share one
 *     direction, one duration and one curve.
 *
 * The builders are pure functions of (config, ctx): same inputs, same timeline. They only build;
 * the caller decides when to play. ctx = { cover, page, dim, backdrop, axis, from, to, startYear, width }.
 */
import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import { SplitText } from "gsap/SplitText";
import { reelGeometry, shutterRanks } from "./config";
import { TONES } from "./stations";

gsap.registerPlugin(CustomEase, SplitText);
CustomEase.create("signature", "M0,0 C0.2,1.5 0.35,1 1,1");
CustomEase.create("signature-exit", "M0,0 C0.55,0 0.85,0.3 1,1");

export { gsap };

export function prefersReducedMotion() {
  return typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Starts the display face downloading, so the first trip never swaps fonts mid-flight. */
export function warmFonts() {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim();
  if (!family || !document.fonts?.load) return Promise.resolve();
  return document.fonts.load(`800 100px ${family}`).then(
    () => undefined,
    () => undefined,
  );
}

/** Resolves true when the timeline completes, false if it is killed first. */
export function finished(tl) {
  return new Promise((resolve) => {
    tl.eventCallback("onComplete", () => resolve(true));
    tl.eventCallback("onInterrupt", () => resolve(false));
  });
}

const ENTER = "signature";
const EXIT = "signature-exit";

/**
 * Fixed timings, in seconds; the knobs in config.js cover the rest. The year is display type and takes
 * the longest entrance; the caption is UI text and enters faster; every exit is quick and straight,
 * about half its entrance, so the next page is never kept waiting.
 */
const T = {
  numeralIn: 0.7,
  numeralOut: 0.3,
  numeralOutStagger: 0.02,
  lineIn: 0.5,
  lineInStagger: 0.05,
  lineOut: 0.25,
  lineOutStagger: 0.03,
  kickerIn: 0.35,
  kickerOut: 0.2,
  needleIn: 0.4,
  needleOut: 0.2,
};

/** A stagger never spreads over more than this share of its phase, however many slices there are. */
const MAX_SPREAD = 0.4;
const spreadStagger = (stagger, last, duration) => (last > 0 ? Math.min(stagger, (duration * MAX_SPREAD) / last) : 0);
/** Skew at full speed, in degrees. A moving numeral leans into its direction of travel, like speed type. */
const MAX_SKEW = 16;
/** Screens per second at which the speed smear is complete. */
const FULL_SPEED = 6;

const all = (root, sel) => Array.from(root.querySelectorAll(sel));
const one = (root, sel) => root.querySelector(sel);
const dir = (ctx) => (ctx.to.year < ctx.from.year ? 1 : -1);

/** Holds each element at its resting width, so a width or weight move never reflows the numeral. */
function pinWidths(els) {
  const widths = els.map((el) => el.getBoundingClientRect().width);
  els.forEach((el, i) => (el.style.width = `${widths[i]}px`));
}

/** The caption's lines rise from behind their masks; the kicker follows. */
function captionIn(tl, cover, at, splits) {
  const title = one(cover, "[data-tt-title]");
  const kicker = one(cover, "[data-tt-kicker]");
  if (!title) return;
  const split = SplitText.create(title, { type: "lines", mask: "lines", linesClass: "tt-line", aria: "none" });
  splits.push(split);
  tl.fromTo(split.lines, { yPercent: 110 }, { yPercent: 0, duration: T.lineIn, ease: ENTER, stagger: T.lineInStagger }, at);
  if (kicker) tl.fromTo(kicker, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: T.kickerIn, ease: ENTER }, at + 0.06);
}

/** Quick and straight: the caption drops behind its masks. Explicit from values, so it seeks cleanly. */
function captionOut(tl, cover, at) {
  const lines = all(cover, "[data-tt-title] .tt-line");
  const kicker = one(cover, "[data-tt-kicker]");
  const ir = { immediateRender: false };
  if (lines.length) tl.fromTo(lines, { yPercent: 0 }, { yPercent: 110, duration: T.lineOut, ease: EXIT, stagger: T.lineOutStagger, ...ir }, at);
  if (kicker) tl.fromTo(kicker, { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -8, duration: T.kickerOut, ease: EXIT, ...ir }, at);
}

/** Every element's covered state, for reduced motion: the cover simply fades in, already in place. */
function settleCover(config, ctx) {
  const { cover } = ctx;
  if (config.mode === "reel") {
    const geo = reelGeometry(config, ctx.from, ctx.to, ctx.width);
    gsap.set(one(cover, "[data-tt-track]"), { x: geo.xAt(ctx.to.year) });
    gsap.set(all(cover, "[data-tt-num]"), { xPercent: -50, yPercent: -62 });
  } else if (config.mode === "push") {
    gsap.set(all(cover, "[data-tt-old]"), { autoAlpha: 0 });
  }
}

/**
 * The outro: the old page slides away in the direction of time while the cover arrives from the other
 * side, the ruler pans to the destination year and the year lands. `covered` is the time at which the
 * cover first hides the whole screen: the caller swaps pages there.
 */
export function buildOut(config, ctx) {
  const s = dir(ctx);
  const w = ctx.width;
  const D = config.travelDuration;
  const ease = config.travelEase;
  const { cover, page, dim, backdrop, axis } = ctx;
  const tl = gsap.timeline({ paused: true });
  const splits = [];
  const revert = () => splits.splice(0).forEach((split) => split.revert());

  // Whatever shows around a page that moves or shrinks is its own color, never the body's.
  tl.set(backdrop, { backgroundColor: TONES[ctx.from.tone] }, 0);

  // Reduced motion: no movement and no fades. The cover is simply there, already in place.
  // (The site itself skips the cover entirely and navigates plainly; this path serves the lab.)
  if (prefersReducedMotion()) {
    settleCover(config, ctx);
    tl.set(cover, { autoAlpha: 1 }, 0).call(() => axis.setYear(ctx.to.year), null, 0);
    cover.dataset.live = "";
    return { timeline: tl, covered: 0, revert };
  }

  // The ruler pans from wherever it was left (a drag may have moved it) to the destination year.
  const ruler = { y: ctx.startYear };
  tl.fromTo(ruler, { y: ctx.startYear }, { y: ctx.to.year, duration: D, ease, onUpdate: () => axis.setYear(ruler.y) }, 0);

  // The leaving page slides with time, recedes, and dims.
  tl.fromTo(page, { x: 0, scale: 1, transformOrigin: "50% 50%" }, { x: s * (config.pageExit / 100) * w, scale: config.pageScale, duration: D, ease, force3D: true }, 0);
  tl.fromTo(dim, { opacity: 0 }, { opacity: config.pageDim, duration: D, ease }, 0);

  let covered = D;

  if (config.mode === "reel") {
    // The years fly past under a fixed needle. One progress drives the track and the speed smear,
    // so the numerals' squeeze is a pure function of where the playhead is, even when scrubbed.
    const geo = reelGeometry(config, ctx.from, ctx.to, w);
    const track = one(cover, "[data-tt-track]");
    const nums = all(cover, "[data-tt-num]");
    const E = gsap.parseEase(ease);
    const yearAt = (p) => ctx.from.year + (ctx.to.year - ctx.from.year) * E(p);
    const speedAt = (p) => {
      const lo = Math.max(0, p - 0.004);
      const hi = Math.min(1, p + 0.004);
      return (Math.abs(E(hi) - E(lo)) / (hi - lo)) * ((geo.n * geo.Y) / w / D);
    };
    const needle = one(cover, "[data-tt-needle]");
    const setX = gsap.quickSetter(track, "x", "px");
    gsap.set(nums, { xPercent: -50, yPercent: -62 });
    const setSkew = nums.map((n) => gsap.quickSetter(n, "skewX", "deg"));
    const progress = { p: 0 };
    const paint = () => {
      const x = geo.xAt(yearAt(progress.p));
      setX(x);
      // The big needle exists only on the reel: it shows once the leading edge has swept past the center.
      const lead = x + (s > 0 ? geo.trackWidth : 0);
      needle.style.opacity = (s > 0 ? lead >= w / 2 : lead <= w / 2) ? "1" : "0";
      const k = config.smear * Math.min(1, speedAt(progress.p) / FULL_SPEED);
      const stretch = `${100 - (100 - config.typeSqueeze) * k}%`;
      nums.forEach((n, i) => {
        n.style.fontStretch = stretch;
        // CSS skew leans a positive angle backwards; negate it so the top leads in the direction of travel.
        setSkew[i](-s * MAX_SKEW * k);
      });
    };
    paint();
    tl.fromTo(progress, { p: 0 }, { p: 1, duration: D, ease: "none", onUpdate: paint }, 0);

    // The first moment the leading edge passes the far side of the screen.
    for (let i = 0; i <= 200; i++) {
      const lead = geo.xAt(yearAt(i / 200)) + (s > 0 ? geo.trackWidth : 0);
      if (s > 0 ? lead >= w : lead <= 0) {
        covered = (i / 200) * D;
        break;
      }
    }
    // The caption rises as the reel settles, so it has landed by the time the pan has.
    captionIn(tl, cover, Math.max(covered, D - T.lineIn * 0.6), splits);
  } else if (config.mode === "shutter") {
    // Slices close one after another from the side time is coming from, then the year stretches up.
    // However many slices, the whole close takes the travel duration.
    const slices = all(cover, "[data-tt-slice]");
    const ranks = shutterRanks(slices.length, s, config.shutterOrigin);
    const last = Math.max(...ranks);
    const stagger = spreadStagger(config.shutterStagger, last, D);
    const per = D - last * stagger;
    slices.forEach((slice, i) =>
      tl.fromTo(slice, { scaleX: 0, transformOrigin: s > 0 ? "0% 50%" : "100% 50%" }, { scaleX: 1, duration: per, ease }, ranks[i] * stagger),
    );
    covered = D;

    const needle = one(cover, "[data-tt-needle]");
    tl.fromTo(needle, { scaleY: 0, transformOrigin: "50% 100%" }, { scaleY: 1, duration: T.needleIn, ease: "power3.out" }, covered - 0.1);
    const digits = all(cover, "[data-tt-digit]");
    pinWidths(digits);
    tl.fromTo(
      all(cover, "[data-tt-digit] > span"),
      { yPercent: 105, fontStretch: `${config.typeSqueeze}%` },
      { yPercent: 0, fontStretch: "100%", duration: T.numeralIn, ease: ENTER, stagger: config.typeStagger },
      covered - 0.12,
    );
    captionIn(tl, cover, covered + 0.05, splits);
  } else {
    // Push: one panel slides in carrying the year we are leaving, then the digits that change roll over.
    const panel = one(cover, "[data-tt-panel]");
    tl.fromTo(panel, { xPercent: -s * 100 }, { xPercent: 0, duration: D, ease }, 0);
    covered = D;
    pinWidths(all(cover, "[data-tt-digit]"));
    const olds = all(cover, "[data-tt-old]");
    const news = all(cover, "[data-tt-new]");
    // The old digits drop out as the panel lands; the new ones stretch up before the old are fully gone.
    const at = D - 0.2;
    tl.fromTo(olds, { yPercent: 0, fontStretch: "100%" }, { yPercent: 110, fontStretch: `${config.typeSqueeze}%`, duration: T.numeralOut, ease: EXIT, stagger: config.typeStagger }, at);
    tl.fromTo(
      news,
      { scaleY: 0, fontStretch: `${config.typeSqueeze}%`, transformOrigin: "50% 100%" },
      { scaleY: 1, fontStretch: "100%", duration: T.numeralIn, ease: ENTER, stagger: config.typeStagger },
      at + 0.15,
    );
    captionIn(tl, cover, at + 0.2, splits);
  }

  cover.dataset.live = "";
  return { timeline: tl, covered, revert };
}

/**
 * The intro: the year leaves quickly, the cover clears in the direction of time, and the new page slides
 * in from the side time came from, with the entrance overshoot. Built so it can sit after buildOut in
 * one seekable timeline: nothing renders until it plays.
 */
export function buildIn(config, ctx) {
  const s = dir(ctx);
  const w = ctx.width;
  const R = config.revealDuration;
  const ease = config.revealEase;
  const { cover, page, dim, backdrop } = ctx;
  const ir = { immediateRender: false };
  const tl = gsap.timeline({ paused: true });

  tl.set(backdrop, { backgroundColor: TONES[ctx.to.tone], immediateRender: false }, 0).set(dim, { opacity: 0, immediateRender: false }, 0);

  // Reduced motion: the cover is simply gone.
  if (prefersReducedMotion()) {
    tl.set(page, { clearProps: "transform", immediateRender: false }, 0).set(cover, { autoAlpha: 0, immediateRender: false }, 0);
    return { timeline: tl };
  }

  captionOut(tl, cover, 0);
  let t0 = 0.08;
  const edge = one(cover, "[data-tt-edge]");

  if (config.mode === "reel") {
    const geo = reelGeometry(config, ctx.from, ctx.to, w);
    const clip = one(cover, "[data-tt-clip]");
    const track = one(cover, "[data-tt-track]");
    const end = geo.xAt(ctx.to.year);
    // The cover wipes away in the direction of travel while its ruler drifts on a little.
    tl.fromTo(clip, { clipPath: "inset(0% 0% 0% 0%)" }, { clipPath: s > 0 ? "inset(0% 0% 0% 100%)" : "inset(0% 100% 0% 0%)", duration: R, ease, ...ir }, t0);
    tl.fromTo(track, { x: end }, { x: end + s * 0.1 * w, duration: R, ease, ...ir }, t0);
    if (edge && config.edgeAccent) {
      tl.fromTo(edge, { x: s > 0 ? 0 : w, autoAlpha: 1 }, { x: s > 0 ? w : 0, duration: R, ease, ...ir }, t0).set(edge, { autoAlpha: 0, immediateRender: false }, t0 + R);
    }
  } else if (config.mode === "shutter") {
    t0 = 0.16;
    const digits = all(cover, "[data-tt-digit] > span");
    tl.fromTo(digits, { yPercent: 0, fontStretch: "100%" }, { yPercent: 110, fontStretch: `${config.typeSqueeze}%`, duration: T.numeralOut, ease: EXIT, stagger: T.numeralOutStagger, ...ir }, 0);
    tl.fromTo(one(cover, "[data-tt-needle]"), { scaleY: 1 }, { scaleY: 0, transformOrigin: "50% 100%", duration: T.needleOut, ease: EXIT, ...ir }, 0);
    // The slices open in the reveal duration, however many there are.
    const slices = all(cover, "[data-tt-slice]");
    const ranks = shutterRanks(slices.length, s, config.shutterOrigin);
    const last = Math.max(...ranks);
    const stagger = spreadStagger(config.shutterStagger, last, R);
    const per = R - last * stagger;
    slices.forEach((slice, i) =>
      tl.fromTo(slice, { scaleX: 1, transformOrigin: s > 0 ? "100% 50%" : "0% 50%" }, { scaleX: 0, duration: per, ease, ...ir }, t0 + ranks[i] * stagger),
    );
  } else {
    t0 = 0.16;
    const digits = all(cover, "[data-tt-digit] > span:not([data-tt-old])");
    tl.fromTo(digits, { yPercent: 0, fontStretch: "100%" }, { yPercent: 110, fontStretch: `${config.typeSqueeze}%`, duration: T.numeralOut, ease: EXIT, stagger: T.numeralOutStagger, ...ir }, 0);
    tl.fromTo(one(cover, "[data-tt-panel]"), { xPercent: 0 }, { xPercent: s * 100, duration: R, ease, ...ir }, t0);
  }

  // The new page arrives from the side time came from, and settles with the entrance overshoot.
  // Translation only: a scale would make the room's canvas measure itself wrong while it mounts.
  tl.fromTo(page, { x: -s * (config.enterShift / 100) * w, scale: 1 }, { x: 0, duration: config.enterDuration, ease: config.enterEase, ...ir }, t0);
  // Once the cover is off the screen it stops catching clicks, even while the page is still settling.
  tl.set(cover, { pointerEvents: "none", immediateRender: false }, t0 + R);
  return { timeline: tl };
}

/**
 * Right before the next page mounts under the cover: stop the leaving page's tweens and park the
 * wrapper, unscaled, exactly where buildIn's slide starts. A page that measures itself as it mounts
 * (the room's canvas) would otherwise read the outro's shrink and size itself wrong until a resize.
 */
export function parkPage(config, ctx) {
  gsap.killTweensOf(ctx.page);
  if (prefersReducedMotion()) gsap.set(ctx.page, { clearProps: "transform" });
  else gsap.set(ctx.page, { x: -dir(ctx) * (config.enterShift / 100) * ctx.width, scale: 1 });
}

/** Hands the page back to its stylesheet once a trip is over. */
export function settle(ctx) {
  gsap.set(ctx.page, { clearProps: "transform,transformOrigin,willChange" });
  gsap.set(ctx.dim, { opacity: 0 });
  gsap.set(ctx.backdrop, { clearProps: "backgroundColor" });
}
