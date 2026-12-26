// From the Mac's screen onto the era's page. The dive ends with the page on the screen, the screen
// filling the window; then the route changes, which takes the Mac away with "/", and the page needs a
// moment to draw (the site's loading screen shows meanwhile; in development, while it compiles). So
// the dive's last frame stays: a still copy over everything, as a trip between eras keeps its cover
// (time-travel/TimeTravel.jsx). The page mounts under it holding its entrance (time-travel/ready.js);
// once it has drawn, by its station's `ready` rule, the frame dissolves into it and the page enters.
// When the page itself was on the screen (live.js), its frame is the cover: the same page, at 1:1.
// Until the page has drawn, presses are held (busy.js: the watch says so); once it has, a page at rest is
// what the frame shows, so presses go through the frame to it, the one held meanwhile first.

import { ARRIVE_EVENT, READY_EVENT, TRAVELLING_ATTR, announceSettled } from "@/app/components/time-travel/ready";
import { cleanPath } from "@/app/components/time-travel/stations";
import { releasePresses } from "./busy";

/** Never longer under the frame than this: a slow page doesn't strand the visitor behind it. */
const MAX_WAIT = 6000;
/** How long the page's priority image may take to exist before decoding it. */
const IMAGE_WAIT = 3000;
/** The field's ordered dither (8×8 Bayer): the order the frame's cells give way in. */
const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1,
  33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];

const frames = (n) =>
  new Promise((resolve) => {
    const step = () => (n-- <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);

/** The page has drawn: its route is in (the address changes as it commits), then its station's rule. */
async function drawn(era, signalled) {
  while (cleanPath(window.location.pathname) !== era.path) await frames(1);
  if (signalled) await signalled;
  else if (era.ready === "image") {
    const start = performance.now();
    let img;
    while (!(img = document.querySelector('.tt-page img[fetchpriority="high"]')) && performance.now() - start < IMAGE_WAIT) await frames(1);
    await img?.decode().catch(() => {});
  }
  await frames(2);
}

/** The page's pictures on screen have decoded, or `wait` ms have passed. */
async function pictures(wait) {
  if (wait <= 0) return;
  const shown = [...document.querySelectorAll(".tt-page img")].filter((img) => {
    const r = img.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
  });
  await Promise.race([Promise.all(shown.map((img) => img.decode().catch(() => {}))), delay(wait)]);
}

let busy = false;

/**
 * @param era         the station going to (stations.js)
 * @param go          changes the route
 * @param draw(g, w, h)  draws the dive's last frame into a 2D context
 * @param frame       or: the page itself, live, already on the screen at 1:1 (live.js), to stay as the cover
 * @param background  under the frame, where it's clear (the field's background)
 * @param hold        the least time the frame stays (ms)
 * @param seen        a page with an entrance shows at rest (whenArrived's `seen`), as the screen showed it
 * @param lead        how long the page is under the frame, once drawn, before the frame gives way (ms)
 * @param pictureWait at rest, how long the frame may wait for the page's pictures on screen to decode (ms)
 * @param reveal      the dissolve into the page (ms)
 * @param style       the dive's resolve style: "bayer" gives way cell by cell, "sweep" top down, "fade"
 * @param cell        a dither cell, CSS px (the field's)
 */
export function arrive({ era, go, draw, frame = null, background = "#181818", hold = 0, seen = true, lead = 0, pictureWait = 300, reveal = 300, style = "bayer", cell = 4 }) {
  if (busy) return;
  busy = true;
  const t0 = performance.now();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let cover = frame;
  let g = null;
  let shield = null;
  if (frame) {
    // the page itself is the cover: over everything now (the real page's axis comes in under it). Its
    // page is a picture and takes no presses: a clear sheet over it takes them, as the canvas does
    Object.assign(frame.style, { zIndex: "1000", transform: "none" });
    shield = document.createElement("div");
    shield.setAttribute("aria-hidden", "true");
    Object.assign(shield.style, { position: "fixed", inset: "0", zIndex: "1001", pointerEvents: "auto" });
    document.body.appendChild(shield);
  } else {
    cover = document.createElement("canvas");
    cover.width = Math.round(window.innerWidth * dpr);
    cover.height = Math.round(window.innerHeight * dpr);
    cover.setAttribute("aria-hidden", "true");
    // over everything, and taking the presses meant for a page no one can see yet
    Object.assign(cover.style, { position: "fixed", inset: "0", width: "100%", height: "100%", zIndex: "1000", pointerEvents: "auto" });
    g = cover.getContext("2d");
    g.fillStyle = background;
    g.fillRect(0, 0, cover.width, cover.height);
    draw(g, cover.width, cover.height);
    document.body.appendChild(cover);
  }

  // The page that mounts under it holds its entrance until the frame gives way (whenArrived), and since
  // nothing moves under a still frame, a heavy page may do its first work at once (whenSettled).
  document.documentElement.setAttribute(TRAVELLING_ATTR, "");
  announceSettled();
  let stopSignal = () => {};
  const signalled =
    era.ready === "signal"
      ? new Promise((resolve) => {
          window.addEventListener(READY_EVENT, resolve, { once: true });
          stopSignal = () => window.removeEventListener(READY_EVENT, resolve);
        })
      : null;
  // Back pressed meanwhile: no page to wait for
  let back = () => {};
  let wentBack = false;
  const backed = new Promise((resolve) => {
    back = () => {
      wentBack = true;
      resolve();
    };
    window.addEventListener("popstate", back, { once: true });
  });

  go();

  Promise.race([drawn(era, signalled), backed, delay(MAX_WAIT)]).then(async () => {
    stopSignal();
    window.removeEventListener("popstate", back);
    // The page has drawn. A page with an entrance shows itself now, under the still frame: at rest when
    // `seen` (the screen has just shown it whole), else its entrance, which starts from blank…
    document.documentElement.removeAttribute(TRAVELLING_ATTR);
    window.dispatchEvent(new CustomEvent(ARRIVE_EVENT, { detail: { seen } }));
    if (seen && !wentBack) {
      // …at rest, once it has drawn that (a frame for its own at-rest state, another to lay it out), it is
      // what the frame shows, at 1:1: the frame is a picture over it now, presses go through it to the page,
      // and the click held meanwhile goes first
      await frames(2);
      shield?.remove();
      cover.style.pointerEvents = "none";
      releasePresses(true);
    } else releasePresses(false);
    // At rest a page of pictures shows them all: it waits for the ones on screen to decode (as /teaching
    // does), so the frame does too, a moment at most…
    if (seen) await pictures(pictureWait);
    // …and gives way once the page has shown itself, and not before the hold is out.
    await delay(Math.max(lead, hold - (performance.now() - t0)));
    const ms = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : reveal;
    if (g) dissolve(cover, g, ms, style, Math.max(1, Math.round(cell * dpr)));
    else {
      shield?.remove();
      dissolveElement(cover, ms, style, Math.max(1, Math.round(cell)));
    }
    busy = false;
  });
}

/** The live frame gives way to the real page under it, the same way, through a mask. */
function dissolveElement(el, ms, style, cell) {
  el.style.pointerEvents = "none";
  if (ms <= 0) return el.remove();
  const tile = document.createElement("canvas");
  tile.width = tile.height = 8 * cell;
  const tg = tile.getContext("2d");
  const size = `${8 * cell}px ${8 * cell}px`;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    const k = easeInOut(t);
    if (style === "fade") el.style.opacity = String(1 - k);
    else if (style === "sweep") el.style.clipPath = `inset(${k * 100}% 0 0 0)`;
    else {
      // the mask keeps the cells whose threshold the dissolve hasn't reached
      const n = Math.round(k * 64);
      tg.clearRect(0, 0, tile.width, tile.height);
      tg.fillStyle = "#000";
      for (let i = 0; i < 64; i++) if (BAYER[i] >= n) tg.fillRect((i % 8) * cell, Math.floor(i / 8) * cell, cell, cell);
      const url = `url(${tile.toDataURL()})`;
      Object.assign(el.style, { maskImage: url, webkitMaskImage: url, maskSize: size, webkitMaskSize: size, maskRepeat: "repeat", webkitMaskRepeat: "repeat" });
    }
    if (t < 1) requestAnimationFrame(step);
    else el.remove();
  };
  requestAnimationFrame(step);
}

/** The frame gives way to the page under it, then goes. */
function dissolve(cover, g, ms, style, cell) {
  cover.style.pointerEvents = "none";
  if (ms <= 0) return cover.remove();
  const tile = document.createElement("canvas");
  tile.width = tile.height = 8 * cell;
  const tg = tile.getContext("2d");
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    const k = easeInOut(t);
    if (style === "fade") cover.style.opacity = String(1 - k);
    else if (style === "sweep") {
      g.clearRect(0, 0, cover.width, Math.ceil(k * cover.height));
    } else {
      // the cells whose threshold the dissolve has passed are cleared; cleared cells stay cleared
      const n = Math.round(k * 64);
      tg.clearRect(0, 0, tile.width, tile.height);
      tg.fillStyle = "#000";
      for (let i = 0; i < 64; i++) if (BAYER[i] < n) tg.fillRect((i % 8) * cell, Math.floor(i / 8) * cell, cell, cell);
      g.globalCompositeOperation = "destination-out";
      g.fillStyle = g.createPattern(tile, "repeat");
      g.fillRect(0, 0, cover.width, cover.height);
      g.globalCompositeOperation = "source-over";
    }
    if (t < 1) requestAnimationFrame(step);
    else cover.remove();
  };
  requestAnimationFrame(step);
}
