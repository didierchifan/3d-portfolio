"use client";
// PROTOTYPE — /proto/home-dither. leva (the pointer model on top, then every knob) + the axis and the dive.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Leva, button, useControls } from "leva";
import { TONES } from "@/app/components/time-travel/stations";
import { SHAPES, createDither } from "./core";
import { BEAMS, TRAVEL, TUNNEL, axisView, createTravel, defaultsOf, startTravel, travelling } from "./travel";
import Axis, { AXIS, LANE } from "./Axis";
import Name from "./Name";
import { DOT } from "./dot";
import { mono } from "./font";
import spotlight from "./variants/spotlight";
import wake from "./variants/wake";
import tiles from "./variants/tiles";
import lens from "./variants/lens";
import "./proto.css";

const VARIANTS = [spotlight, wake, tiles, lens];

const LABELS = { square: "Squares", circle: "Circles", triangle: "Triangles", diamond: "Diamonds" };
// Codrops' per-shape palettes; squares take the site's own orange on its ink.
const PRESETS = {
  square: { ink: "#f97316", background: "#181818" },
  circle: { ink: "#55ffa7", background: "#001d1d" },
  triangle: { ink: "#5ab0ff", background: "#0d1021" },
  diamond: { ink: "#f6cf3e", background: "#080603" },
};
const STASH = "hd-config"; // the working config, kept across a trip to an era page and back

const readParam = (key) => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(key));
const writeParam = (key, value) => {
  const url = new URL(window.location.href);
  url.searchParams.set(key, value);
  window.history.replaceState(null, "", url);
};
const newSeed = () => Math.floor(Math.random() * 100000);
const pick = (values, schema) => Object.fromEntries(Object.keys(schema).filter((k) => k in (values ?? {})).map((k) => [k, values[k]]));
/** Transient leva folder: each knob writes into `target` and never re-renders React. */
const transient = (schema, target) =>
  Object.fromEntries(Object.entries(schema).map(([k, c]) => [k, { ...c, onChange: (v) => (target[k] = v) }]));

export default function Harness() {
  const router = useRouter();
  // Spotlight, every load: the pointer model isn't kept in the URL (a saved config still restores its own)
  const [index, setIndex] = useState(0);
  const palettes = useRef(structuredClone(PRESETS));
  const look = useRef(null);
  if (!look.current) {
    const shape = SHAPES.includes(readParam("shape")) ? readParam("shape") : "triangle";
    look.current = { shape, ...palettes.current[shape], seed: 1, pixelSize: 4, snap: true, level: -0.65, drift: 0.05 };
  }
  const knobs = useRef(null);
  knobs.current ??= {
    travel: defaultsOf(TRAVEL),
    tunnel: defaultsOf(TUNNEL),
    beams: defaultsOf(BEAMS),
    lane: defaultsOf(LANE),
    dot: defaultsOf(DOT),
    axis: null,
  };
  const travel = useRef(null);
  travel.current ??= createTravel();
  const axis = useRef(null);
  const [moving, setMoving] = useState(false);

  const variant = VARIANTS[index];
  const params = useMemo(() => Object.fromEntries(Object.entries(variant.controls).map(([k, c]) => [k, c.value])), [variant]);
  const indexRef = useRef(index);
  const paramsRef = useRef(params);
  indexRef.current = index;
  paramsRef.current = params;

  // ---------- toast ----------
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(0);
  const say = useCallback((text, ms = 1600) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);

  /** One panel section's values, as JSON on the clipboard. */
  const copyConfig = useCallback(
    (name, data) => {
      const text = JSON.stringify(data, null, 2);
      const done = navigator.clipboard?.writeText(text) ?? Promise.reject();
      done.then(
        () => say(`Copied ${name} config`),
        () => say(`Couldn't copy ${name}: clipboard blocked`, 2600),
      );
    },
    [say],
  );

  // ---------- config: everything the screen is, seed included ----------
  const axisKnobsRef = useRef(null);
  const snapshot = useCallback(
    () => ({
      variant: VARIANTS[indexRef.current].name,
      look: { ...look.current },
      palettes: structuredClone(palettes.current),
      pointer: { ...paramsRef.current },
      axis: pick(axisKnobsRef.current, AXIS),
      lane: { ...knobs.current.lane },
      dot: { ...knobs.current.dot },
      travel: { ...knobs.current.travel },
      tunnel: { ...knobs.current.tunnel },
      beams: { ...knobs.current.beams },
    }),
    [],
  );

  const [saved, setSaved] = useState([]);
  useEffect(() => {
    fetch("/proto/home-dither/save")
      .then((r) => (r.ok ? r.json() : []))
      .then(setSaved)
      .catch(() => {});
  }, []);
  const save = useCallback(async () => {
    const config = snapshot();
    navigator.clipboard?.writeText(JSON.stringify(config, null, 2)).catch(() => {});
    try {
      const res = await fetch("/proto/home-dither/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      setSaved(out.saved);
      say(`Saved → ${out.path}`, 2600);
    } catch {
      say("Copied (the save endpoint is dev-only)", 2600);
    }
  }, [snapshot, say]);

  // ---------- leva ----------
  // The pointer model, first in the panel (order -1 sorts it above every folder).
  const [, setPointer] = useControls(() => ({
    pointer: {
      value: VARIANTS[0].name,
      options: VARIANTS.map((v) => v.name),
      order: -1,
      onChange: (name, _path, { initial }) => {
        if (initial) return;
        const i = VARIANTS.findIndex((v) => v.name === name);
        if (i >= 0) setIndex(i);
      },
    },
  }));
  // keys 1–4 and saved configs switch it too: the select always shows the one in use
  useEffect(() => setPointer({ pointer: VARIANTS[index].name }), [index, setPointer]);

  const setLookRef = useRef(null);
  const [, setLook] = useControls("Look", () => ({
    shape: {
      value: look.current.shape,
      options: Object.fromEntries(SHAPES.map((s) => [LABELS[s], s])),
      onChange: (v, _path, { initial }) => {
        const changed = v !== look.current.shape;
        look.current.shape = v;
        if (initial || !changed) return;
        writeParam("shape", v);
        setLookRef.current?.({ ink: palettes.current[v].ink, background: palettes.current[v].background });
      },
    },
    seed: { value: look.current.seed, step: 1, onChange: (v) => (look.current.seed = Math.round(v)) },
    ink: {
      value: look.current.ink,
      onChange: (v) => {
        look.current.ink = v;
        palettes.current[look.current.shape].ink = v;
      },
    },
    background: {
      value: look.current.background,
      onChange: (v) => {
        look.current.background = v;
        palettes.current[look.current.shape].background = v;
      },
    },
    pixelSize: { value: 4, min: 2, max: 12, step: 1, label: "dot (px)", onChange: (v) => (look.current.pixelSize = v) },
    snap: { value: true, label: "cell snap", onChange: (v) => (look.current.snap = v) },
    level: { value: -0.65, min: -1.2, max: 0.2, step: 0.01, label: "field level", onChange: (v) => (look.current.level = v) },
    drift: { value: 0.05, min: 0, max: 0.4, step: 0.005, label: "drift", onChange: (v) => (look.current.drift = v) },
    "new seed": button(() => setLookRef.current?.({ seed: newSeed() })),
    "copy look": button(() => copyConfig("Look", { ...look.current, palettes: palettes.current })),
    save: button(() => save()),
  }));
  setLookRef.current = setLook;

  const [axisKnobs, setAxis] = useControls("Axis", () => ({
    ...AXIS,
    "copy axis": button(() => copyConfig("Axis", pick(axisKnobsRef.current, AXIS))),
  }));
  axisKnobsRef.current = axisKnobs;
  knobs.current.axis = axisKnobs; // the field reads the axis's size, so the lane grows with it
  const [, setDot] = useControls("Dot", () => ({
    ...transient(DOT, knobs.current.dot),
    "copy dot": button(() => copyConfig("Dot", { ...knobs.current.dot })),
  }));
  const [, setLane] = useControls("Lane", () => ({
    ...transient(LANE, knobs.current.lane),
    "copy lane": button(() => copyConfig("Lane", { ...knobs.current.lane })),
  }));
  const [, setTravel] = useControls("Travel", () => ({
    ...transient(TRAVEL, knobs.current.travel),
    "copy travel": button(() => copyConfig("Travel", { ...knobs.current.travel })),
  }));
  const [, setTunnel] = useControls("Tunnel", () => ({
    ...transient(TUNNEL, knobs.current.tunnel),
    "copy tunnel": button(() => copyConfig("Tunnel", { ...knobs.current.tunnel })),
  }));
  // read only when Travel › ride is "beams"; always shown, so the panel keeps its layout
  const [, setBeams] = useControls("Beams", () => ({
    ...transient(BEAMS, knobs.current.beams),
    "copy beams": button(() => copyConfig("Beams", { ...knobs.current.beams })),
  }));

  // ---------- applying a saved config ----------
  const pendingPointer = useRef(null);
  const setVariantRef = useRef(null);
  const select = useCallback((i) => {
    if (i >= 0 && i < VARIANTS.length) setIndex(i);
  }, []);
  const apply = useCallback(
    (config) => {
      if (!config) return;
      if (config.palettes) palettes.current = structuredClone(config.palettes);
      if (config.look) {
        look.current.shape = config.look.shape ?? look.current.shape;
        setLook(pick(config.look, { shape: 1, seed: 1, ink: 1, background: 1, pixelSize: 1, snap: 1, level: 1, drift: 1 }));
        writeParam("shape", look.current.shape);
      }
      if (config.axis) setAxis(pick(config.axis, AXIS));
      if (config.lane) setLane(pick(config.lane, LANE));
      if (config.dot) setDot(pick(config.dot, DOT));
      if (config.travel) setTravel(pick(config.travel, TRAVEL));
      if (config.tunnel) setTunnel(pick(config.tunnel, TUNNEL));
      if (config.beams) setBeams(pick(config.beams, BEAMS));
      const i = VARIANTS.findIndex((v) => v.name === config.variant);
      if (i >= 0 && i !== indexRef.current) {
        pendingPointer.current = config.pointer;
        select(i);
      } else if (config.pointer) setVariantRef.current?.(config.pointer);
    },
    [setLook, setAxis, setLane, setDot, setTravel, setTunnel, setBeams, select],
  );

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
  // under them: on resize, font load, or a copy change.
  const name = useRef(null);
  useEffect(() => {
    const els = [axis.current?.hintEl(), name.current].filter(Boolean);
    const measure = () => {
      knobs.current.boxes = els.map((el) => {
        const r = el.getBoundingClientRect();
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
  }, []);

  // What the lane must clear around the axis (axis px above / below the line), measured by the axis.
  const onFit = useCallback((fit) => (knobs.current.laneFit = fit), []);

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

  // ---------- keyboard: 1–4 pick the pointer model; the arrows belong to the axis ----------
  useEffect(() => {
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= VARIANTS.length) select(n - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [select]);

  return (
    <div className={`hd-root ${mono.variable}`}>
      <Stage key={index} variant={variant} look={look.current} params={params} knobs={knobs.current} travel={travel.current} onFrame={onFrame} />
      <VariantControls
        key={`c${index}`}
        variant={variant}
        params={params}
        pending={pendingPointer}
        setRef={setVariantRef}
        onCopy={copyConfig}
      />

      <Name ref={name} hidden={moving} knobs={knobs.current.dot} />
      <Axis ref={axis} knobs={axisKnobs} start={2022} disabled={moving} onTravel={onTravel} onFit={onFit} />

      <Rail saved={saved} onApply={(entry) => (apply(entry.config), say("Applied"))} />
      {/* On a phone the panel starts collapsed, under the name. */}
      <Leva
        collapsed={window.innerWidth < 640}
        titleBar={window.innerWidth <= 640 ? { position: { x: 0, y: 162 } } : true}
      />
      <div className="proto-toast" data-show={toast ? "" : undefined} role="status">
        {toast ?? ""}
      </div>
    </div>
  );
}

function Stage({ variant, look, params, knobs, travel, onFrame }) {
  const canvas = useRef(null);
  useEffect(
    () => createDither({ canvas: canvas.current, variant, look, params, knobs, travel, onFrame }),
    [variant, look, params, knobs, travel, onFrame],
  );
  return <canvas ref={canvas} className="hd-canvas" aria-hidden="true" />;
}

function VariantControls({ variant, params, pending, setRef, onCopy }) {
  const [, set] = useControls(variant.name, () => ({
    ...transient(variant.controls, params),
    [`copy ${variant.name.toLowerCase()}`]: button(() => onCopy(variant.name, { ...params })),
  }));
  setRef.current = (values) => set(pick(values, variant.controls));
  useEffect(() => {
    if (!pending.current) return;
    set(pick(pending.current, variant.controls));
    pending.current = null;
  }, [set, pending, variant]);
  return null;
}

function Rail({ saved, onApply }) {
  return (
    <nav className="proto-rail" aria-label="Saved configs">
      <span className="proto-rail-title">Saved</span>
      {saved.length === 0 && <span className="proto-rail-empty">Nothing yet: “save” in Look.</span>}
      {saved.map((entry, i) => {
        const time = new Date(entry.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return (
          <button key={entry.id} type="button" className="proto-rail-item" onClick={() => onApply(entry)}>
            {saved.length - i}. {time} · {entry.config.variant} · {entry.config.look?.shape} · #{entry.config.look?.seed}
            {entry.config.travel?.ride === "beams" ? ` · beams (${entry.config.beams?.style ?? "glow"})` : ""}
          </button>
        );
      })}
    </nav>
  );
}
