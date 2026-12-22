// The era pages as screenshots, for the screen's "page" content: the time-travel lab's stand-ins
// (1440 × 900 and 390 × 844). The page still to come shows "Soon".
import homeShot from "../time-travel/shots/home.jpg";
import homeMobileShot from "../time-travel/shots/home-mobile.jpg";
import archShot from "../time-travel/shots/architecture.jpg";
import archMobileShot from "../time-travel/shots/architecture-mobile.jpg";
import presentShot from "../time-travel/shots/present.jpg";
import presentMobileShot from "../time-travel/shots/present-mobile.jpg";
import teachingShot from "../time-travel/shots/teaching.jpg";
import teachingMobileShot from "../time-travel/shots/teaching-mobile.jpg";
import pingpongShot from "../time-travel/shots/pingpong.jpg";
import pingpongMobileShot from "../time-travel/shots/pingpong-mobile.jpg";
import punctoranjShot from "../time-travel/shots/punctoranj.jpg";
import punctoranjMobileShot from "../time-travel/shots/punctoranj-mobile.jpg";
import soonShot from "../time-travel/shots/soon.jpg";
import soonMobileShot from "../time-travel/shots/soon-mobile.jpg";

const SOON = { wide: soonShot.src, narrow: soonMobileShot.src };
const SHOTS = {
  "/a-web-gl-story": { wide: homeShot.src, narrow: homeMobileShot.src },
  "/m-arch": { wide: archShot.src, narrow: archMobileShot.src },
  "/teaching": { wide: teachingShot.src, narrow: teachingMobileShot.src },
  "/ping-pong-6": { wide: pingpongShot.src, narrow: pingpongMobileShot.src },
  "/punctoranj": { wide: punctoranjShot.src, narrow: punctoranjMobileShot.src },
  "/dj-ing": SOON,
  "/building-websites": { wide: presentShot.src, narrow: presentMobileShot.src },
};

/** A tall viewport takes the phone's screenshot. */
export const isNarrow = () => window.innerWidth / window.innerHeight < 0.8;

const cache = new Map();

/** The era's screenshot, decoded (null if there is none or it fails). */
export function loadShot(path, narrow = isNarrow()) {
  const src = SHOTS[path]?.[narrow ? "narrow" : "wide"];
  if (!src) return Promise.resolve(null);
  if (!cache.has(src)) {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    cache.set(
      src,
      img
        .decode()
        .then(() => img)
        .catch(() => null),
    );
  }
  return cache.get(src);
}
