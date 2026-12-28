"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import saved from "./travel.config.json";
import { normalizeConfig } from "./config";
import { ARRIVE_EVENT, READY_EVENT, TRAVELLING_ATTR, announceSettled } from "./ready";
import { cleanPath, stationAt } from "./stations";
import { notePage, watchReturns } from "@/app/components/mac/back";
import TimeAxis from "./TimeAxis";
import TravelCover from "./TravelCover";
import "./time-travel.css";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The saved look of the transition. Tune it in the lab (/lab/time-travel, dev only); saving rewrites the file. */
const CONFIG = normalizeConfig(saved);

/**
 * In development /controls is the homepage with its leva panel. A visit that starts there returns
 * there: the eras' Home links lead back to /controls instead of "/", so a tuning session survives a trip.
 */
const CONTROLS_PATH = process.env.NODE_ENV === "development" ? "/controls" : null;
const HOME_PATH = "/";
/** The era a path shows; "/" and /controls are the homepage, which is no era. */
const eraAt = stationAt;

/** GSAP and the timeline builders load on idle or on intent, never with the room's first paint. */
let enginePromise;
const loadEngine = () => (enginePromise ??= import("./engine"));

/** Upper bound on waiting under the cover. A slow page never strands the visitor behind it. */
const MAX_WAIT = 6000;
/** Upper bound on waiting for the priority image to exist before decoding it. */
const IMAGE_WAIT = 3000;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const frames = (count) =>
  new Promise((resolve) => {
    const step = () => (count-- <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  });

function listenOnce(event) {
  let stop = () => {};
  const promise = new Promise((resolve) => {
    const on = () => resolve();
    window.addEventListener(event, on, { once: true });
    stop = () => window.removeEventListener(event, on);
  });
  return [promise, stop];
}

async function priorityImage(root) {
  const start = performance.now();
  let img;
  while (!(img = root?.querySelector('img[fetchpriority="high"]')) && performance.now() - start < IMAGE_WAIT) await frames(1);
  await img?.decode().catch(() => {});
}

/**
 * The frame around the eras: the time axis at the bottom, and the travel between eras. A trip plays
 * the outro, swaps the route while the cover hides the screen, waits for the new page to draw, then
 * plays the intro. One trip at a time. Back and Forward never play a trip: the axis glides instead.
 */
export default function TimeTravel({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const station = eraAt(pathname);
  const pathRef = useRef(pathname);
  // Where home is for this visit: "/", or /controls for a visit that started on the panel.
  const homeHref = useRef(HOME_PATH);
  const page = useRef(null);
  const dim = useRef(null);
  const backdrop = useRef(null);
  const cover = useRef(null);
  const axis = useRef(null);
  const busy = useRef(false);
  const pushed = useRef(false);
  const arrival = useRef(null);
  const [trip, setTrip] = useState(null);

  const warm = useCallback(() => {
    loadEngine()
      .then((engine) => engine.warmFonts())
      .catch(() => {});
  }, []);

  const travel = useCallback((to, { startYear } = {}) => {
    const from = eraAt(pathRef.current);
    if (busy.current || !from || !to || to.path === from.path) return false;
    const href = to.path;
    // Reduced motion: no cover, no fades. A plain navigation; the axis jumps to the new era.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.push(href, { scroll: false });
      return true;
    }
    busy.current = true;
    pushed.current = false;
    setTrip({
      id: Date.now(),
      from,
      to,
      href,
      startYear: startYear ?? axis.current?.getYear() ?? from.year,
      width: window.innerWidth,
      config: CONFIG,
    });
    return true;
  }, [router]);

  const end = useCallback(() => {
    busy.current = false;
    arrival.current = null;
    setTrip(null);
  }, []);

  // The route moved. Expected: the trip's page has arrived. Unexpected before the swap (Back pressed
  // mid-outro): abandon the trip and let the axis glide.
  useEffect(() => {
    pathRef.current = pathname;
    notePage(pathname);
    const path = cleanPath(pathname);
    if (path === HOME_PATH || path === CONTROLS_PATH) homeHref.current = path;
    const waiting = arrival.current;
    if (waiting && cleanPath(pathname) === waiting.path) waiting.resolve();
    else if (busy.current && !pushed.current) end();
  }, [pathname, end]);

  // Warm the engine and the display face once the page has settled.
  const onStation = !!station;
  useEffect(() => {
    if (!onStation) return;
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 2500));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const id = idle(warm, { timeout: 5000 });
    return () => cancel(id);
  }, [onStation, warm]);

  // Any other link between two eras travels too, such as the albums' Home link.
  useEffect(() => {
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!link || link.closest(".tt-axis") || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // Home, in a visit that started on /controls: back to the panel.
      if (cleanPath(url.pathname) === HOME_PATH && homeHref.current !== HOME_PATH) {
        e.preventDefault();
        e.stopPropagation();
        router.push(homeHref.current);
        return;
      }
      const to = eraAt(url.pathname);
      const from = eraAt(window.location.pathname);
      if (!to || !from || to === from) return;
      // Before React sees it, so next/link never starts its own navigation.
      e.preventDefault();
      e.stopPropagation();
      travel(to);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [travel, router]);

  // Home from an era's page (a link, Back, Forward): the homepage comes out of the Mac's screen, the
  // page left on it (app/components/mac/back.js). After the links above: home in a /controls visit is theirs.
  useEffect(() => watchReturns(router), [router]);

  useIsomorphicLayoutEffect(() => {
    if (!trip) return;
    let alive = true;
    let ctx = null;
    let revert = () => {};
    let settle = () => {};
    const timelines = [];
    const [signalled, stopListening] = trip.to.ready === "signal" ? listenOnce(READY_EVENT) : [null, () => {}];
    const arrived = new Promise((resolve) => (arrival.current = { path: trip.href, resolve }));
    // The page that mounts under the cover holds its entrance until the intro (see whenArrived).
    document.documentElement.setAttribute(TRAVELLING_ATTR, "");

    const run = async () => {
      const engine = await loadEngine();
      if (!alive) return;
      ctx = {
        cover: cover.current,
        page: page.current,
        dim: dim.current,
        backdrop: backdrop.current,
        axis: axis.current,
        from: trip.from,
        to: trip.to,
        startYear: trip.startYear,
        width: trip.width,
      };
      settle = () => engine.settle(ctx);

      const out = engine.buildOut(trip.config, ctx);
      revert = out.revert;
      timelines.push(out.timeline);
      // Swap the route the moment the cover hides the whole screen; the outro finishes over the load.
      out.timeline.call(
        () => {
          pushed.current = true;
          // The next page mounts into an unscaled wrapper, so it measures its real size.
          engine.parkPage(trip.config, ctx);
          router.push(trip.href, { scroll: false });
        },
        null,
        out.covered,
      );
      const ready = arrived.then(async () => {
        if (signalled) await signalled;
        else if (trip.to.ready === "image") await priorityImage(page.current);
        await frames(2);
      });
      out.timeline.play();
      if (!(await engine.finished(out.timeline)) || !alive) return;
      // The year has landed and the cover holds still: a heavy page may do its first work now.
      announceSettled();

      await Promise.race([Promise.all([ready, delay(trip.config.hold * 1000)]), delay(MAX_WAIT)]);
      if (!alive) return;

      const intro = engine.buildIn(trip.config, ctx);
      timelines.push(intro.timeline);
      intro.timeline.play();
      window.dispatchEvent(new Event(ARRIVE_EVENT));
      if (!(await engine.finished(intro.timeline)) || !alive) return;
      end();
      // The room's canvas measured itself while its page was offset: let it measure once more at rest.
      window.dispatchEvent(new Event("resize"));
    };

    run().catch((error) => {
      console.error(error);
      if (alive) {
        if (!pushed.current) router.push(trip.href);
        end();
      }
    });

    return () => {
      alive = false;
      stopListening();
      document.documentElement.removeAttribute(TRAVELLING_ATTR);
      // A trip cut short never leaves a page waiting for its intro.
      window.dispatchEvent(new Event(ARRIVE_EVENT));
      timelines.forEach((tl) => tl.kill());
      revert();
      settle();
    };
  }, [trip, router, end]);

  const framed = !!station || !!trip;
  return (
    <>
      <div ref={backdrop} className="tt-backdrop" aria-hidden="true" hidden={!framed} />
      <div ref={page} className="tt-page" data-station={framed ? "" : undefined}>
        {children}
      </div>
      {framed && (
        <>
          <div ref={dim} className="tt-dim" aria-hidden="true" />
          {trip && <TravelCover key={trip.id} ref={cover} trip={trip} config={trip.config} />}
          <TimeAxis ref={axis} current={station ?? trip.to} driven={!!trip} locked={!!trip} onSelect={travel} onIntent={warm} />
        </>
      )}
    </>
  );
}
