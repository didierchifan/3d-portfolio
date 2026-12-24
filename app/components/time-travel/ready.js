/** A page tells a travel waiting under the cover that it has drawn. */
export const READY_EVENT = "timetravel:ready";

export function signalTravelReady() {
  if (typeof window === "undefined") return;
  window[READY_FLAG] = window.location.pathname;
  window.dispatchEvent(new CustomEvent(READY_EVENT, { detail: { path: window.location.pathname } }));
}

/** …and leaves word on its window, for whoever asks after the event (the Mac's live frame polls it). */
export const READY_FLAG = "__timetravelReady";

/**
 * The homepage's Mac loads an era page live inside its screen, for the end of its dive (a frame marked
 * data-mac-preview, app/components/mac/live.js). That page shows at rest, as the real one will, and
 * isn't a visit (a page counting visits asks inPreview()).
 */
export const PREVIEW_ATTR = "data-mac-preview";
export const inPreview = () => {
  try {
    return !!window.frameElement?.hasAttribute(PREVIEW_ATTR);
  } catch {
    return false;
  }
};

/**
 * A trip marks the document while it runs, and announces the moment its intro starts revealing the new
 * page. A page with an entrance waits for that moment instead of playing it under the cover.
 */
export const ARRIVE_EVENT = "timetravel:arrive";
export const TRAVELLING_ATTR = "data-travelling";
/** Upper bound on waiting for a trip's intro; past it, the entrance plays anyway. */
const ARRIVE_WAIT = 8000;

/**
 * Calls `play` once the page is on screen: on the next frame, or when the trip carrying it reveals it.
 * `play({ seen })`: `seen` when the visitor has just seen the page whole (the homepage's Mac dives into
 * it, app/components/mac/arrive.js), or this is the Mac's live frame of it: it shows at rest rather than
 * entering from blank.
 */
export function whenArrived(play) {
  if (typeof window === "undefined") return () => {};
  let timer;
  let frame;
  const go = (e) => {
    cancel();
    play({ seen: !!e?.detail?.seen || inPreview() });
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
 * From the moment a trip's outro has finished until its intro, the cover holds still: nothing on screen
 * moves. A page with heavy first work (a WebGL scene mounting and uploading its textures blocks the main
 * thread for a few hundred ms) does it then, so it never stalls the year mid-entrance.
 */
export const SETTLED_EVENT = "timetravel:settled";
const SETTLED = "settled";

/** Called by the trip once its outro has finished. */
export function announceSettled() {
  document.documentElement.setAttribute(TRAVELLING_ATTR, SETTLED);
  window.dispatchEvent(new Event(SETTLED_EVENT));
}

/** Whether heavy work may start now: no trip is running, or its cover holds still. */
export function travelSettled() {
  if (typeof document === "undefined") return true;
  const state = document.documentElement.getAttribute(TRAVELLING_ATTR);
  return state === null || state === SETTLED;
}

/** Calls `start` at once if travelSettled(), or when the trip's cover holds still. */
export function whenSettled(start) {
  if (travelSettled()) {
    start();
    return () => {};
  }
  const go = () => {
    cancel();
    start();
  };
  const cancel = () => {
    window.removeEventListener(SETTLED_EVENT, go);
    window.removeEventListener(ARRIVE_EVENT, go);
    clearTimeout(timer);
  };
  window.addEventListener(SETTLED_EVENT, go);
  // A trip cut short announces its arrival as it unwinds.
  window.addEventListener(ARRIVE_EVENT, go);
  const timer = setTimeout(go, ARRIVE_WAIT);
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
