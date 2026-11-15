/** A page tells a travel waiting under the cover that it has drawn. */
export const READY_EVENT = "timetravel:ready";

export function signalTravelReady() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(READY_EVENT, { detail: { path: window.location.pathname } }));
}

/**
 * A trip marks the document while it runs, and announces the moment its intro starts revealing the new
 * page. A page with an entrance waits for that moment instead of playing it under the cover.
 */
export const ARRIVE_EVENT = "timetravel:arrive";
export const TRAVELLING_ATTR = "data-travelling";
/** Upper bound on waiting for a trip's intro; past it, the entrance plays anyway. */
const ARRIVE_WAIT = 8000;

/** Calls `play` once the page is on screen: on the next frame, or when the trip carrying it reveals it. */
export function whenArrived(play) {
  if (typeof window === "undefined") return () => {};
  let timer;
  let frame;
  const go = () => {
    cancel();
    play();
  };
  const cancel = () => {
    window.removeEventListener(ARRIVE_EVENT, go);
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
  if (document.documentElement.hasAttribute(TRAVELLING_ATTR)) {
    window.addEventListener(ARRIVE_EVENT, go, { once: true });
    timer = setTimeout(go, ARRIVE_WAIT);
  } else {
    frame = requestAnimationFrame(go);
  }
  return cancel;
}

/**
 * A page that spans years points at one moment inside its range: the axis marks that (fractional)
 * year in the accent. `null` takes the mark away.
 */
export const MARK_EVENT = "timetravel:mark";

export function markYear(year) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MARK_EVENT, { detail: { year } }));
}
