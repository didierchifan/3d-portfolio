// From an era's page back to the homepage, out of the Mac's screen: the dive, the other way. The page
// being left stays on screen exactly as it was (the browser's own picture of it, a view transition's
// old snapshot) while the homepage mounts under it, its camera at the frustum match: the window is the
// Mac's screen. Then the camera pulls back out of the screen. The picture rides the glass (laid on it as
// live.js lays the era's page on the way in) and gives way, cell by cell, to the Mac's own one-bit
// screen, as the dive resolved out of it; then the Mac comes out whole, standing on the axis.
//
// TimeTravel (the frame around every page) notes each route (notePage) and watches the ways home: a
// link to the homepage from an era's page, and Back or Forward onto it (watchReturns). The Mac's page
// asks homecoming() as it mounts. Without view transitions (or on Back with a swipe the browser animates
// itself) the route changes as it always did, and the Mac still comes out of its screen, from its own
// picture of the page (mac.js). With reduced motion the homepage just opens on the era left.

import { cleanPath, stationAt } from "@/app/components/time-travel/stations";
import { quadTransform } from "./live";

/** The pages that mount the Mac. */
const MAC_PATHS = new Set(["/", "/mac-lab"]);
/** Longest the page left stays still while the homepage gets ready (the browser gives up at 4 s). */
const READY_WAIT = 2500;
const ATTR = "data-mac-back";
/** The Mac's raster, in its pixels (screen.js RASTER): the resolve's cells. */
const RASTER_W = 512;
const RASTER_H = 342;
const VARS = ["--mac-back-t", "--mac-back-o", "--mac-back-clip", "--mac-back-mask", "--mac-back-mask-size", "--mac-back-mask-pos"];
/** The field's ordered dither (8×8 Bayer), the shader's bayer8: the order the screen's cells resolve in. */
const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1,
  33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];
/**
 * The picture of the page left over the homepage: on top of it (the new page is live under it), laid
 * where the Mac puts it, cut by its dissolve. A long, still animation keeps the transition open; it is
 * ended (skipped: nothing left to see) once the picture has gone.
 */
const CSS = `
html[${ATTR}]::view-transition-group(root){animation:mac-back-hold 60s linear}
html[${ATTR}]::view-transition-old(root),html[${ATTR}]::view-transition-new(root){animation:none;mix-blend-mode:normal}
html[${ATTR}]::view-transition-old(root){z-index:1;transform-origin:0 0;transform:var(--mac-back-t,none);opacity:var(--mac-back-o,1);clip-path:var(--mac-back-clip,none);-webkit-mask-image:var(--mac-back-mask,none);mask-image:var(--mac-back-mask,none);-webkit-mask-size:var(--mac-back-mask-size,auto);mask-size:var(--mac-back-mask-size,auto);-webkit-mask-position:var(--mac-back-mask-pos,0 0);mask-position:var(--mac-back-mask-pos,0 0);-webkit-mask-repeat:repeat;mask-repeat:repeat}
@keyframes mac-back-hold{from{opacity:1}to{opacity:1}}
`;

const pages = { now: null, before: null };
let trip = null;
let tiles = null;

const stillMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The dissolve's masks: tile k keeps the cells whose threshold is under k (of 64), 8 px a cell. */
function bayerTiles() {
  if (tiles) return tiles;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  tiles = [];
  for (let k = 0; k <= 64; k++) {
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = "#000";
    for (let i = 0; i < 64; i++) if (BAYER[i] < k) g.fillRect((i % 8) * 8, Math.floor(i / 8) * 8, 8, 8);
    tiles.push(`url(${c.toDataURL()})`);
  }
  return tiles;
}

function clearPicture() {
  const root = document.documentElement;
  root.removeAttribute(ATTR);
  VARS.forEach((v) => root.style.removeProperty(v));
}

/**
 * A way back to the Mac's page, from an era's page: { from (the station left), to (path), vt (the view
 * transition holding the page left, or null), done }.
 */
function newTrip(from, to) {
  const t = {
    from,
    to,
    vt: null,
    release: null, // lets the view transition go on: the homepage is drawn under the picture
    painted: false,
    done: false,
    /**
     * The Mac is at the match, its first frame ready to draw: paint() draws it. Resolves true once the
     * picture of the page left is over it (the transition runs), false without one.
     */
    async begin(paint) {
      if (!t.vt || !t.release || t.done) return false;
      bayerTiles();
      paint();
      t.painted = true;
      t.release();
      try {
        await t.vt.ready;
        return !t.done;
      } catch {
        return false;
      }
    },
    /**
     * Lays the picture on the screen's window (a quad, client px; the viewport's corners at the match)
     * and dissolves it into the screen, in the dive's resolve `style`: `r` is the share still showing (1
     * whole, 0 gone). `win` is the window in the raster ({ x, y, w, h }, 0..1, mac.js glassWindow): the
     * dissolve's cells are the screen's own pixels, so the picture gives way exactly where the dive's
     * resolve would have.
     */
    show(quad, r, { style, win }) {
      if (t.done) return;
      const s = document.documentElement.style;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const exact = Math.abs(quad[0]) < 0.01 && Math.abs(quad[1]) < 0.01 && Math.abs(quad[4] - w) < 0.01 && Math.abs(quad[5] - h) < 0.01;
      s.setProperty("--mac-back-t", exact ? "none" : quadTransform(quad, w, h));
      if (style === "fade") s.setProperty("--mac-back-o", String(r));
      else if (style === "sweep") {
        // the rows above the resolve's front still show the page
        const keep = Math.min(h, Math.max(0, ((r - win.y) / win.h) * h));
        s.setProperty("--mac-back-clip", `inset(0 0 ${h - keep}px 0)`);
      } else {
        // the cells the resolve would still show the page in (the shader's threshold), on its pixel grid
        let k = 0;
        for (let v = 0; v < 64; v++) if (((v + 0.5) / 64) * 0.999 + 0.0005 < r) k++;
        const cw = w / (win.w * RASTER_W);
        const ch = h / (win.h * RASTER_H);
        s.setProperty("--mac-back-mask", k >= 64 ? "none" : bayerTiles()[k]);
        s.setProperty("--mac-back-mask-size", `${8 * cw}px ${8 * ch}px`);
        s.setProperty("--mac-back-mask-pos", `${-((win.x * RASTER_W) % 8) * cw}px ${-((win.y * RASTER_H) % 8) * ch}px`);
      }
    },
    /** The picture has gone, or the way back was cut short: the transition ends. */
    end() {
      if (t.done) return;
      t.done = true;
      t.release?.();
      if (t.vt) {
        t.vt.skipTransition();
        t.vt.finished.finally(() => {
          if (!trip || trip === t || trip.done) clearPicture();
        });
      }
    },
  };
  return t;
}

/** TimeTravel notes every route: the Mac's page asks which page it was left from. */
export function notePage(path) {
  const now = cleanPath(path);
  if (now === pages.now) return;
  pages.before = pages.now;
  pages.now = now;
  if (!MAC_PATHS.has(now)) {
    trip = null;
    return;
  }
  const from = stationAt(pages.before ?? "");
  if (!trip && from) trip = newTrip(from, now);
}

/**
 * Asked by the Mac's page as it mounts: the way back it is the end of (once per arrival), or null (a
 * first visit, or the way back is over).
 */
export function homecoming() {
  if (typeof window === "undefined") return null;
  const here = cleanPath(window.location.pathname);
  if (!MAC_PATHS.has(here)) return null;
  if (trip) return trip.to === here && !trip.done ? trip : null;
  // the page mounted before TimeTravel noted the route: the page left is still the one noted
  const from = stationAt((pages.now !== here ? pages.now : pages.before) ?? "");
  if (!from) return null;
  trip = newTrip(from, here);
  return trip;
}

/**
 * Leaving an era's page for the Mac's: the browser keeps a picture of the page, and `go` changes the
 * route under it. false: not a way back that keeps a picture (go is not called).
 */
function leave(to, go) {
  const from = stationAt(pages.now ?? window.location.pathname);
  if (!from || !MAC_PATHS.has(to) || !document.startViewTransition || stillMotion() || (trip && !trip.done && trip.vt)) return false;
  const t = newTrip(from, to);
  trip = t;
  if (!document.getElementById("mac-back-css")) {
    const style = document.createElement("style");
    style.id = "mac-back-css";
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  document.documentElement.setAttribute(ATTR, "");
  t.vt = document.startViewTransition(
    () =>
      new Promise((resolve) => {
        t.release = resolve;
        go();
        // a homepage that isn't ready in time: the picture goes, and the Mac comes out of its own
        setTimeout(() => {
          if (t.painted) return;
          resolve();
          t.end();
        }, READY_WAIT);
      }),
  );
  t.vt.finished.finally(() => {
    if (trip !== t || t.done) return;
    // ended by the browser (another transition, the tab hidden): nothing to lay on the glass any more
    t.done = true;
    clearPicture();
  });
  return true;
}

/** Watches the ways home from an era's page (a link, Back or Forward). Returns the cleanup. */
export function watchReturns(router) {
  if (typeof document === "undefined" || !document.startViewTransition) return () => {};
  let replaying = false;
  const onClick = (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    if (!leave(cleanPath(url.pathname), () => router.push(url.pathname + url.search + url.hash))) return;
    // before React sees it, so next/link never starts its own navigation
    e.preventDefault();
    e.stopPropagation();
  };
  // Back or Forward onto the homepage: held from the router (this listens first) until the picture is
  // taken, then handed to it as it came. A swipe the browser animates itself goes straight through.
  const onPop = (e) => {
    if (replaying || e.hasUAVisualTransition) return;
    const { state } = e;
    const replay = () => {
      replaying = true;
      window.dispatchEvent(new PopStateEvent("popstate", { state }));
      replaying = false;
    };
    if (leave(cleanPath(window.location.pathname), replay)) e.stopImmediatePropagation();
  };
  document.addEventListener("click", onClick, true);
  window.addEventListener("popstate", onPop, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    window.removeEventListener("popstate", onPop, true);
  };
}
