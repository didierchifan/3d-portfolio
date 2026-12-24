// The lock screen (phones), shared by the homepage (app/components/mac/MacHome.jsx) and the dithered
// homepage it grew from (Home.jsx, at /controls).
//
// Phones open locked, as the first iPhones did: the field, the name in the middle, and a slide at the
// bottom. The axis, its hint and its buttons wait (and the Mac, on the homepage). Slid, the thumb shows
// its check and a ripple runs out through the field from it; as it reaches the name the letters rise to
// the top one by one ("opening": opening.js times it). Then the slide goes and the axis comes in with
// its buttons ("open", OPEN_MS), then it's settled (null).
import { useCallback, useEffect, useRef, useState } from "react";
import { TOUCH } from "./Axis";
import { plan } from "./opening";

export const OPEN_MS = 700;
/** With reduced motion each step is this short, and nothing travels. */
export const STILL_MS = 150;
// Slid on this page load. Kept in the module, not in storage: back from an era page (a trip inside the
// site) the axis is still open, and every refresh locks it again.
let unlocked = false;
const lockedAtStart = () => !unlocked && window.matchMedia(TOUCH).matches;
/** The name's dot and letters, which the lock screen moves one by one. */
const moversOf = (name) => [...(name?.querySelectorAll(".hd-name__mover") ?? [])];

/**
 * @param name      a ref to the Name's element
 * @param getKnobs  () => the field's knobs: reads .opening (the rise's timing), writes .wave (the ripple)
 * @param open      opens unlocked (back from an era's page, the homepage comes out of the Mac's screen)
 * @returns { lock: "locked" | "opening" | "open" | null, gated (the axis waits), round (a key for a fresh
 *            slide), unlock(point) (slid; the ripple sets off from `point`, client px), relock() }
 */
export function useLock(name, getKnobs, { open = false } = {}) {
  const knobsOf = useRef(getKnobs);
  knobsOf.current = getKnobs;
  const [lock, setLock] = useState(() => {
    if (open) unlocked = true;
    return lockedAtStart() ? "locked" : null;
  });
  const openingMs = useRef(STILL_MS);

  const unlock = useCallback(
    (point) => {
      unlocked = true;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const els = moversOf(name.current);
      if (still || !point || !name.current) {
        openingMs.current = STILL_MS;
        els.forEach((el) => el.style.removeProperty("--hd-at"));
      } else {
        const knobs = knobsOf.current();
        const o = knobs.opening;
        const { at, ease, done } = plan(point, els.map((el) => el.getBoundingClientRect()), o);
        // set before the state changes, so the transitions start with them
        els.forEach((el, i) => el.style.setProperty("--hd-at", `${Math.round(at[i])}ms`));
        name.current.style.setProperty("--hd-rise", `${o.rise}ms`);
        name.current.style.setProperty("--hd-ease", ease);
        knobs.wave = { x: point.x, y: point.y, at: performance.now() };
        openingMs.current = done;
      }
      setLock("opening");
    },
    [name],
  );

  // the panels: lock it again, to see it open again (a fresh slide each time)
  const [round, setRound] = useState(0);
  const relock = useCallback(() => {
    unlocked = false;
    knobsOf.current().wave = null;
    moversOf(name.current).forEach((el) => el.style.removeProperty("--hd-at"));
    setRound((r) => r + 1);
    setLock("locked");
  }, [name]);

  useEffect(() => {
    if (lock !== "opening" && lock !== "open") return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ms = still ? STILL_MS : lock === "opening" ? openingMs.current : OPEN_MS;
    const id = setTimeout(() => setLock(lock === "opening" ? "open" : null), ms);
    return () => clearTimeout(id);
  }, [lock]);

  return { lock, gated: lock === "locked" || lock === "opening", round, unlock, relock };
}
