// The era's page itself, live, inside the Mac's screen. A screenshot can only match the page at the size
// it was taken (1440 × 900), so at the end of the dive it was scaled and cropped to the window, and the
// page that followed jumped. Instead, once a trip is asked for, the page loads in a frame the window's
// size, laid on the glass under the Mac's canvas (between it and the field): as the screen resolves, the
// canvas clears where the page has resolved and the page shows through, and at the frustum match the
// frame is the window, 1:1, the destination page exactly. Then it becomes the cover the route changes
// under (arrive.js). A page that hasn't drawn in time leaves the dive to the screenshot.
//
// The page runs on this page's main thread, so its heavy start (the room's and ping-pong's scenes: a
// third of a second in one frame) would stop the dive mid-flight: the Mac reads the disk first (mac.js
// holds the camera still until the page has drawn, or leaves the page if it takes too long), and once
// drawn, the page is held as it is (its animation frames stop): from there on it is a picture, the
// size of the window.

import { PREVIEW_ATTR, READY_FLAG } from "@/app/components/time-travel/ready";
import { cleanPath } from "@/app/components/time-travel/stations";

/** How long a page at rest may take to decode its pictures (/teaching's own bound). */
const PICTURES_WAIT = 1500;
/** How long its priority image may take to exist. */
const IMAGE_WAIT = 3000;

const frames = (n) =>
  new Promise((resolve) => {
    const step = () => (n-- <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The CSS transform that lays a w × h box onto a quad (client px: top left, top right, bottom right,
 * bottom left): the projective map of the unit square onto the quad, scaled to the box.
 */
export function quadTransform(q, w, h) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = den ? (dx3 * dy2 - dx2 * dy3) / den : 0;
  const k = den ? (dx1 * dy3 - dx3 * dy1) / den : 0;
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + k * x3;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + k * y3;
  return `matrix3d(${a / w},${d / w},0,${g / w},${b / h},${e / h},0,${k / h},0,0,1,0,${x0},${y0},0,1)`;
}

/**
 * Stops a frame's page where it is: its animation frames are kept and never run. A site it embeds runs
 * on in its own process, and a small one (the room's laptop, a live site in a 3D scene) is drawn again
 * at every step of the camera, a frame dropped every few: it is left out of the picture (its screen
 * goes dark). A page that is one embed, the window's size (/punctoranj), keeps it.
 */
function hold(win) {
  try {
    win.requestAnimationFrame = () => 0;
    win.cancelAnimationFrame = () => {};
    const area = win.innerWidth * win.innerHeight;
    for (const f of win.document.querySelectorAll("iframe")) {
      const r = f.getBoundingClientRect();
      if (r.width * r.height < area / 2) f.style.visibility = "hidden";
    }
  } catch {
    // gone already
  }
}

/** The page in the frame has drawn, by its station's `ready` rule; at rest, its pictures on screen too. */
async function drawn(frame, era, alive) {
  const win = () => frame.contentWindow;
  const doc = () => frame.contentDocument;
  // its own document, not the frame's first blank one
  while (alive() && !(doc() && doc().readyState !== "loading" && cleanPath(win().location.pathname) === era.path)) await frames(1);
  if (era.ready === "signal") {
    while (alive() && win()?.[READY_FLAG] !== era.path) await frames(1);
  } else if (era.ready === "image") {
    const start = performance.now();
    let img;
    while (alive() && !(img = doc()?.querySelector('.tt-page img[fetchpriority="high"]')) && performance.now() - start < IMAGE_WAIT) await frames(1);
    await img?.decode().catch(() => {});
  }
  if (!alive()) return;
  const vw = win().innerWidth;
  const vh = win().innerHeight;
  const shown = [...doc().querySelectorAll(".tt-page img")].filter((img) => {
    const r = img.getBoundingClientRect();
    return r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  });
  await Promise.race([Promise.all(shown.map((img) => img.decode().catch(() => {}))), delay(PICTURES_WAIT)]);
  await frames(2);
}

export function createLive() {
  let frame = null;
  let era = null;
  let ready = false;
  let token = 0;

  const fit = () => {
    if (!frame) return;
    frame.style.width = `${window.innerWidth}px`;
    frame.style.height = `${window.innerHeight}px`;
  };
  window.addEventListener("resize", fit);

  return {
    /** The era whose page is loading or loaded. */
    get era() {
      return era;
    },
    /** Loads the era's page (a fresh frame each time: changing a frame's address would add to the history). */
    prepare(next) {
      if (!next || (frame && era?.path === next.path)) return;
      this.release();
      era = next;
      const mine = ++token;
      frame = document.createElement("iframe");
      frame.setAttribute(PREVIEW_ATTR, "");
      frame.setAttribute("aria-hidden", "true");
      frame.setAttribute("tabindex", "-1");
      frame.title = "";
      // under the Mac's canvas (z-index 2), over the field; out of sight until the canvas clears over it
      Object.assign(frame.style, {
        position: "fixed",
        left: "0",
        top: "0",
        border: "0",
        margin: "0",
        padding: "0",
        zIndex: "1",
        pointerEvents: "none",
        transformOrigin: "0 0",
        transform: "scale(0)",
        colorScheme: "normal",
      });
      fit();
      frame.src = next.path;
      document.body.appendChild(frame);
      drawn(frame, next, () => mine === token).then(() => {
        if (mine !== token) return;
        hold(frame.contentWindow);
        ready = true;
        frame.dataset.ready = "";
      });
    },
    /** Has the page drawn (the dive asks as its resolve begins)? */
    ready(at) {
      return ready && !!at && era?.path === at.path;
    },
    /** Is the era's page on its way (the dive waits for it)? */
    loading(at) {
      return !ready && !!frame && !!at && era?.path === at.path;
    },
    /** Lays the frame on the screen's window (a quad, client px), or exactly on the window at the match. */
    show(q) {
      if (!frame) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const exact = Math.abs(q[0]) < 0.01 && Math.abs(q[1]) < 0.01 && Math.abs(q[4] - w) < 0.01 && Math.abs(q[5] - h) < 0.01;
      frame.style.transform = exact ? "none" : quadTransform(q, w, h);
    },
    /** Hands the frame over (it becomes the cover the route changes under); this lets go of it. */
    take() {
      const f = frame;
      frame = null;
      era = null;
      ready = false;
      token++;
      return f;
    },
    release() {
      token++;
      frame?.remove();
      frame = null;
      era = null;
      ready = false;
    },
    destroy() {
      this.release();
      window.removeEventListener("resize", fit);
    },
  };
}
