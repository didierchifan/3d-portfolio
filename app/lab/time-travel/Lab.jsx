"use client";

import { button, folder, LevaPanel, useControls, useCreateStore } from "leva";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { normalizeConfig, sampleConfig } from "@/app/components/time-travel/config";
import { SLOWMO, freshSeed, knobFolders, pickKnobs as pick } from "@/app/components/time-travel/knobs";
import { STATIONS } from "@/app/components/time-travel/stations";
import TimeAxis from "@/app/components/time-travel/TimeAxis";
import TravelCover from "@/app/components/time-travel/TravelCover";
import homeShot from "./shots/home.jpg";
import homeMobileShot from "./shots/home-mobile.jpg";
import archShot from "./shots/architecture.jpg";
import archMobileShot from "./shots/architecture-mobile.jpg";
import presentShot from "./shots/present.jpg";
import presentMobileShot from "./shots/present-mobile.jpg";
import teachingShot from "./shots/teaching.jpg";
import teachingMobileShot from "./shots/teaching-mobile.jpg";
import pingpongShot from "./shots/pingpong.jpg";
import pingpongMobileShot from "./shots/pingpong-mobile.jpg";
import punctoranjShot from "./shots/punctoranj.jpg";
import punctoranjMobileShot from "./shots/punctoranj-mobile.jpg";
import soonShot from "./shots/soon.jpg";
import soonMobileShot from "./shots/soon-mobile.jpg";
import "./lab.css";

/** Stand-ins for the pages: screenshots, so a replay costs nothing. The page still to come has "Soon". */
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
const HOME = STATIONS.find((s) => s.path === "/a-web-gl-story"); // the lab starts in the room
const other = (station) => STATIONS.find((s) => s.path !== station.path);
const keyOf = (config) => JSON.stringify(normalizeConfig(config));

function schema(initial, actions) {
  return {
    Preview: folder({
      "travel (space)": button(() => actions.current.travel()),
      "replay (r)": button(() => actions.current.replay()),
      "new variation (n)": button(() => actions.current.vary()),
      "save (s)": button(() => actions.current.save()),
      slowmo: { ...SLOWMO, value: 1 },
      load: { value: 0, min: 0, max: 2000, step: 50, label: "fake load ms" },
      scrub: { value: 0, min: 0, max: 1, step: 0.001 },
    }),
    ...knobFolders(initial),
  };
}

const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function Lab({ initialConfig, initialSaved, configPath }) {
  const start = useMemo(() => normalizeConfig(initialConfig), [initialConfig]);
  const store = useCreateStore();
  const actions = useRef({});
  const [values, set] = useControls(() => schema(start, actions), { store });
  const [seed, setSeed] = useState(start.seed);
  const config = useMemo(() => normalizeConfig({ ...pick(values), seed }), [values, seed]);
  const configKey = JSON.stringify(config);
  const configRef = useRef(config);
  configRef.current = config;
  const preview = useRef(values);
  preview.current = values;

  const [engine, setEngine] = useState(null);
  const [narrow, setNarrow] = useState(false);
  const [at, setAt] = useState(HOME);
  const [trip, setTrip] = useState(null);
  const [saved, setSaved] = useState(initialSaved);
  const [liveKey, setLiveKey] = useState(() => keyOf(start));
  const [toast, setToast] = useState(null);
  const atRef = useRef(at);
  atRef.current = at;
  const tripRef = useRef(trip);
  tripRef.current = trip;

  const page = useRef(null);
  const dim = useRef(null);
  const backdrop = useRef(null);
  const cover = useRef(null);
  const axis = useRef(null);
  const shots = useRef({});
  const master = useRef(null);
  const tripId = useRef(0);

  useEffect(() => {
    import("@/app/components/time-travel/engine").then((e) => {
      setEngine(e);
      e.warmFonts();
    });
  }, []);

  useEffect(() => {
    const measure = () => setNarrow(window.innerWidth < 700);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  /** A trip carries its own copy of the config, so a knob moving mid-flight never mixes two configs. */
  const go = useCallback((from, to, startYear) => {
    setAt(from);
    setTrip({ id: ++tripId.current, from, to, startYear: startYear ?? from.year, width: window.innerWidth, config: configRef.current });
  }, []);

  actions.current = {
    travel: () => go(atRef.current, other(atRef.current)),
    replay: () => {
      const last = tripRef.current;
      if (last) go(last.from, last.to);
      else go(atRef.current, other(atRef.current));
    },
    vary: () => {
      const next = freshSeed();
      setSeed(next);
      set(pick(sampleConfig(next)));
    },
    apply: (picked) => {
      const next = normalizeConfig(picked);
      if (keyOf(next) === keyOf(configRef.current)) return actions.current.replay();
      setSeed(next.seed);
      set(pick(next));
    },
    save: async () => {
      const current = configRef.current;
      navigator.clipboard?.writeText(JSON.stringify(current, null, 2)).catch(() => {});
      try {
        const res = await fetch("/lab/time-travel/save", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ config: current }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setSaved(data.saved);
        setLiveKey(keyOf(data.config));
        setToast(`Saved → ${data.path} · copied to clipboard`);
      } catch (error) {
        setToast(`Copied to clipboard, but saving failed: ${error.message}`);
      }
    },
  };

  // Build the whole trip as one seekable timeline: outro, swap, hold (+ fake load), intro.
  useLayoutEffect(() => {
    if (!trip || !engine) return;
    const { gsap } = engine;
    const ctx = {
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
    const { load, slowmo } = preview.current;
    engine.settle(ctx);
    const fromShot = shots.current[trip.from.path];
    const toShot = shots.current[trip.to.path];
    gsap.set(fromShot, { autoAlpha: 1 });
    gsap.set(toShot, { autoAlpha: 0 });
    axis.current.setYear(trip.startYear);

    const out = engine.buildOut(trip.config, ctx);
    const intro = engine.buildIn(trip.config, ctx);
    // As in production, the destination becomes the current era when the pages swap, scrubbed or played.
    const tl = gsap.timeline({
      paused: true,
      onUpdate: () => {
        const now = tl.time() >= out.covered ? trip.to : trip.from;
        if (atRef.current !== now) setAt((atRef.current = now));
      },
    });
    tl.add(out.timeline.paused(false), 0)
      .set(fromShot, { autoAlpha: 0 }, out.covered)
      .set(toShot, { autoAlpha: 1 }, out.covered)
      .add(intro.timeline.paused(false), out.timeline.duration() + trip.config.hold + load / 1000);
    tl.timeScale(slowmo);
    master.current = tl;
    tl.play(0);
    return () => {
      tl.kill();
      out.revert();
    };
  }, [trip, engine]);

  // A handle for scripted captures: seek a frame, or start a trip from the console.
  useEffect(() => {
    window.timeTravelLab = {
      seek: (progress) => master.current?.pause().progress(progress),
      duration: () => master.current?.duration() ?? 0,
      travel: () => actions.current.travel(),
      replay: () => actions.current.replay(),
      set: (partial) => set(partial),
    };
    return () => delete window.timeTravelLab;
  }, [set]);

  // First trip as soon as the engine is in.
  useEffect(() => {
    if (!engine) return;
    const id = setTimeout(() => actions.current.travel(), 500);
    return () => clearTimeout(id);
  }, [engine]);

  // Any knob: replay the same trip with the new config. Compared with the last value rather than
  // skipping a first run, so React's double-run of effects in development never fires a replay.
  const lastKey = useRef(configKey);
  useEffect(() => {
    if (lastKey.current === configKey) return;
    lastKey.current = configKey;
    const id = setTimeout(() => actions.current.replay(), 260);
    return () => clearTimeout(id);
  }, [configKey]);

  useEffect(() => {
    master.current?.timeScale(values.slowmo);
  }, [values.slowmo]);

  const lastScrub = useRef(values.scrub);
  useEffect(() => {
    if (lastScrub.current === values.scrub) return;
    lastScrub.current = values.scrub;
    master.current?.pause().progress(values.scrub);
  }, [values.scrub]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
      const key = e.key.toLowerCase();
      if (key === " ") {
        e.preventDefault();
        actions.current.travel();
      } else if (key === "r") actions.current.replay();
      else if (key === "n") actions.current.vary();
      else if (key === "s") actions.current.save();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(id);
  }, [toast]);

  // Click anywhere on the stage: a new variation. The panel, rail, and axis keep their own clicks.
  const onStageClick = (e) => {
    if (!(e.target instanceof Element) || e.target.closest(".tt-axis, .lab-ui, [class*='leva-']")) return;
    actions.current.vary();
  };

  const edited = configKey !== keyOf(sampleConfig(seed));

  return (
    <div className="lab" onClick={onStageClick}>
      <div ref={backdrop} className="tt-backdrop" aria-hidden="true" />
      <div ref={page} className="tt-page lab-page">
        {STATIONS.map((s) => (
          // eslint-disable-next-line @next/next/no-img-element -- a full-bleed stand-in, not content
          <img
            key={s.path}
            ref={(el) => (shots.current[s.path] = el)}
            className="lab-shot"
            data-initial={s.path === HOME.path ? "" : undefined}
            src={narrow ? SHOTS[s.path].narrow : SHOTS[s.path].wide}
            alt=""
            draggable={false}
          />
        ))}
      </div>
      <div ref={dim} className="tt-dim" aria-hidden="true" />
      {trip && <TravelCover key={trip.id} ref={cover} trip={trip} config={trip.config} />}
      <TimeAxis
        ref={axis}
        current={at}
        driven
        onSelect={(to, options) => {
          if (to.path !== atRef.current.path) go(atRef.current, to, options?.startYear);
        }}
      />

      <div className="lab-ui lab-panel">
        <LevaPanel
          store={store}
          fill={false}
          titleBar={{ title: "Time travel", filter: false }}
          theme={{ sizes: { rootWidth: "340px", controlWidth: "150px" } }}
        />
      </div>

      <aside className="lab-ui lab-rail" aria-label="Saved variations">
        <p className="lab-rail__title">Saved</p>
        {saved.length === 0 ? (
          <p className="lab-rail__empty">Press S to keep one</p>
        ) : (
          saved.map((item) => (
            <button key={item.id} type="button" className="lab-rail__item" data-live={keyOf(item.config) === liveKey || undefined} onClick={() => actions.current.apply(item.config)}>
              <span className="lab-rail__mode">{item.config.mode}</span>
              <span className="lab-rail__seed">#{item.config.seed}</span>
              <time className="lab-rail__time">{time(item.savedAt)}</time>
            </button>
          ))
        )}
      </aside>

      <div className="lab-ui lab-hud">
        <p className="lab-hud__seed">
          <b>{config.mode}</b> · seed {config.seed}
          {edited ? " · edited" : ""}
          {configKey === liveKey ? " · live" : ""}
        </p>
        <p className="lab-hud__help">Click the stage for a new variation · Space travel · R replay · S save to {configPath}</p>
      </div>

      {toast && (
        <p className="lab-ui lab-toast" role="status">
          {toast}
        </p>
      )}
    </div>
  );
}
