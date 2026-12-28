"use client";
// The homepage: a Bayer-dither field that answers the pointer, the time axis across the middle, and
// the dive into an era. Every setting comes from config.json. /controls (development only) passes
// Tweaks.jsx, the leva panel that tunes them live and saves them back to that file; "/" never loads it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { TONES } from "@/app/components/time-travel/stations";
import { createDither } from "./core";
import { BEAMS, TRAVEL, TUNNEL, axisView, createTravel, startTravel, travelling } from "./travel";
import Axis, { AXIS, TOUCH } from "./Axis";
import Name from "./Name";
import { DOT } from "./dot";
import { OPENING } from "./opening";
import { useLock } from "./lock";
import { mono } from "./font";
import { DEFAULT_LOOK, LOOK_KEYS, PRESETS, VARIANTS, fill, pick } from "./settings";
import CONFIG from "./config.json";
import "./home.css";

// The lock screen's slide (Unlock.jsx: LiquidGlass's slide-to-confirm, on its WebGL2 glass). Fetched
// only when a phone is locked, so desktops (and phones already unlocked) never download it.
const Unlock = dynamic(() => import("./Unlock"), { ssr: false });

const STASH = "hd-config"; // the settings in use, kept across a trip to an era page and back
const FOLDERS = { dot: DOT, travel: TRAVEL, tunnel: TUNNEL, beams: BEAMS, opening: OPENING };

// Phones open locked (lock.js). They picture the page from outside the field's loop (the glass): its
// canvas has to keep its last frame.
const readableField = () => window.matchMedia(TOUCH).matches;

export default function Home({ Tweaks = null }) {
  const router = useRouter();
  const [index, setIndex] = useState(() => Math.max(0, VARIANTS.findIndex((v) => v.name === CONFIG.variant)));
  const palettes = useRef(null);
  palettes.current ??= structuredClone({ ...PRESETS, ...CONFIG.palettes });
  const look = useRef(null);
  look.current ??= { ...DEFAULT_LOOK, ...pick(CONFIG.look, LOOK_KEYS) };
  const knobs = useRef(null);
  knobs.current ??= Object.fromEntries(Object.entries(FOLDERS).map(([name, schema]) => [name, fill(schema, CONFIG[name])]));
  const [axisKnobs, setAxisKnobs] = useState(() => fill(AXIS, CONFIG.axis));
  const axisKnobsRef = useRef(axisKnobs);
  axisKnobsRef.current = axisKnobs;
  const travel = useRef(null);
  travel.current ??= createTravel();
  const axis = useRef(null);
  const [moving, setMoving] = useState(false);

  // ---------- the lock screen (phones) ----------
  const gate = useRef(null);
  const name = useRef(null);
  const { lock, gated, round, unlock, relock } = useLock(name, () => knobs.current); // gated: the axis waits
  const [readable] = useState(readableField);

  // Each pointer model's knobs, by name: the saved model's as saved, the others at their defaults. One
  // object per model for the visit, so the panel's changes outlive a switch to another model and back.
  const pointers = useRef({});
  const variant = VARIANTS[index];
  const params = useMemo(
    () => (pointers.current[variant.name] ??= fill(variant.controls, variant.name === CONFIG.variant ? CONFIG.pointer : null)),
    [variant],
  );
  const indexRef = useRef(index);
  const paramsRef = useRef(params);
  indexRef.current = index;
  paramsRef.current = params;

  /** Everything the screen is, seed included: what "save" writes, and what a trip stashes. */
  const snapshot = useCallback(
    () => ({
      variant: VARIANTS[indexRef.current].name,
      look: { ...look.current },
      palettes: structuredClone(palettes.current),
      pointer: { ...paramsRef.current },
      axis: { ...axisKnobsRef.current },
      ...Object.fromEntries(Object.keys(FOLDERS).map((name) => [name, { ...knobs.current[name] }])),
    }),
    [],
  );

  // The panel (when there is one) mirrors every change made from here.
  const mirror = useRef(null);
  const setAxis = useCallback((key, value) => setAxisKnobs((a) => (a[key] === value ? a : { ...a, [key]: value })), []);
  /** Take on a whole config (a saved one, or the stash after a trip). */
  const apply = useCallback((config) => {
    if (!config) return;
    if (config.palettes) palettes.current = structuredClone(config.palettes);
    if (config.look) Object.assign(look.current, pick(config.look, LOOK_KEYS));
    if (config.axis) setAxisKnobs((a) => ({ ...a, ...pick(config.axis, AXIS) }));
    for (const [name, schema] of Object.entries(FOLDERS)) if (config[name]) Object.assign(knobs.current[name], pick(config[name], schema));
    const v = VARIANTS.find((x) => x.name === config.variant);
    if (v) {
      if (config.pointer) Object.assign((pointers.current[v.name] ??= fill(v.controls)), pick(config.pointer, v.controls));
      setIndex(VARIANTS.indexOf(v));
    }
    mirror.current?.(config);
  }, []);

  // Back from an era page: pick up where the trip left off.
  useEffect(() => {
    try {
      const stash = sessionStorage.getItem(STASH);
      if (!stash) return;
      sessionStorage.removeItem(STASH);
      apply(JSON.parse(stash));
    } catch {}
  }, [apply]);

  // ---------- the trip ----------
  const onTravel = useCallback(
    (inst, glideTo) => {
      if (travelling(travel.current)) return;
      const era = inst.s;
      router.prefetch(era.path);
      setMoving(true);
      glideTo(inst.pos, () => {
        try {
          sessionStorage.setItem(STASH, JSON.stringify(snapshot()));
        } catch {}
        startTravel(travel.current, era, TONES[era.tone] ?? TONES.ink, (navigate) => {
          if (navigate) router.push(era.path);
        });
      });
    },
    [router, snapshot],
  );

  // Where the texts that float on the field sit (the how-to line, the name), for the field's clearings
  // under them: on resize, font load, or a copy change. On the lock screen the slide has the how-to
  // line's clearing. The name's is its place at the top, wherever the lock screen has its letters:
  // the h1's layout box (offset*, fixed, so from the viewport), which the letters' moves leave alone.
  useEffect(() => {
    const els = [gated ? gate.current : axis.current?.hintEl(), name.current].filter(Boolean);
    const boxOf = (el) =>
      el === name.current ? { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight } : el.getBoundingClientRect();
    const measure = () => {
      knobs.current.boxes = els.map((el) => {
        const r = boxOf(el);
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width / 2, h: r.height / 2 };
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    els.forEach((el) => ro.observe(el));
    window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [gated]);

  const movingRef = useRef(false);
  const onFrame = useCallback((t, light) => {
    const { zoom, opacity } = axisView(t, knobs.current.travel);
    axis.current?.setCamera(zoom, opacity);
    axis.current?.light(light);
    const busy = t.phase !== "idle";
    if (busy !== movingRef.current) {
      movingRef.current = busy;
      setMoving(busy);
    }
  }, []);

  // What the panel reaches: the live settings (it writes into them) and the ways to change them.
  const home = useMemo(
    () => ({ look, palettes, knobs, axis: axisKnobsRef, setAxis, select: setIndex, snapshot, apply, mirror, relock }),
    [setAxis, snapshot, apply, relock],
  );

  return (
    <div className={`hd-root ${mono.variable}`} data-lock={lock ?? undefined}>
      <Stage key={index} variant={variant} look={look.current} params={params} knobs={knobs.current} travel={travel.current} onFrame={onFrame} readable={readable} />
      <Name ref={name} hidden={moving} knobs={knobs.current.dot} />
      <Axis ref={axis} knobs={axisKnobs} start={2022} disabled={moving || gated} onTravel={onTravel} />
      {/* `dark`: the slide's dark look (tailwind's darkMode is "selector"), whatever the phone's theme */}
      {lock && (
        <div ref={gate} className="hd-unlock dark">
          <Unlock key={round} onOpen={unlock} />
        </div>
      )}
      {Tweaks && <Tweaks home={home} index={index} params={params} />}
    </div>
  );
}

function Stage({ variant, look, params, knobs, travel, onFrame, readable }) {
  const canvas = useRef(null);
  useEffect(
    () => createDither({ canvas: canvas.current, variant, look, params, knobs, travel, onFrame, readable }),
    [variant, look, params, knobs, travel, onFrame, readable],
  );
  return <canvas ref={canvas} className="hd-canvas" aria-hidden="true" />;
}
