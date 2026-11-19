"use client";
// PROTOTYPE — /proto/home-dither. Picker (pointer model) + leva (every knob) + the axis and the dive.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Leva, button, useControls } from "leva";
import { TONES } from "@/app/components/time-travel/stations";
import { SHAPES, createDither } from "./core";
import { TRAVEL, TUNNEL, createTravel, defaultsOf, startTravel, travelling } from "./travel";
import Axis, { AXIS } from "./Axis";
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
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Transient leva folder: each knob writes into `target` and never re-renders React. */
const transient = (schema, target) =>
  Object.fromEntries(Object.entries(schema).map(([k, c]) => [k, { ...c, onChange: (v) => (target[k] = v) }]));

export default function Harness() {
  const router = useRouter();
  const [index, setIndex] = useState(() => {
    const v = parseInt(readParam("v"), 10);
    return v >= 1 && v <= VARIANTS.length ? v - 1 : 0;
  });
  const palettes = useRef(structuredClone(PRESETS));
  const look = useRef(null);
  if (!look.current) {
    const shape = SHAPES.includes(readParam("shape")) ? readParam("shape") : "triangle";
    look.current = { shape, ...palettes.current[shape], seed: 1, pixelSize: 4, snap: true, level: -0.65, drift: 0.05 };
  }
  const knobs = useRef(null);
  knobs.current ??= { travel: defaultsOf(TRAVEL), tunnel: defaultsOf(TUNNEL) };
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
      travel: { ...knobs.current.travel },
      tunnel: { ...knobs.current.tunnel },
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
  const [, setTravel] = useControls("Travel", () => ({
    ...transient(TRAVEL, knobs.current.travel),
    "copy travel": button(() => copyConfig("Travel", { ...knobs.current.travel })),
  }));
  const [, setTunnel] = useControls("Tunnel", () => ({
    ...transient(TUNNEL, knobs.current.tunnel),
    "copy tunnel": button(() => copyConfig("Tunnel", { ...knobs.current.tunnel })),
  }));

  // ---------- applying a saved config ----------
  const pendingPointer = useRef(null);
  const setVariantRef = useRef(null);
  const select = useCallback((i) => {
    if (i < 0 || i >= VARIANTS.length) return;
    setIndex(i);
    writeParam("v", i + 1);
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
      if (config.travel) setTravel(pick(config.travel, TRAVEL));
      if (config.tunnel) setTunnel(pick(config.tunnel, TUNNEL));
      const i = VARIANTS.findIndex((v) => v.name === config.variant);
      if (i >= 0 && i !== indexRef.current) {
        pendingPointer.current = config.pointer;
        select(i);
      } else if (config.pointer) setVariantRef.current?.(config.pointer);
    },
    [setLook, setAxis, setTravel, setTunnel, select],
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

  const movingRef = useRef(false);
  const onFrame = useCallback((t) => {
    const k = knobs.current.travel;
    let zoom = 1;
    let opacity = 1;
    if (t.phase === "dive") {
      zoom = k.fov / Math.max(t.cam, 1);
      opacity = 1 - smoothstep(1, 2.6, zoom);
    } else if (t.phase === "arrived" || t.phase === "hold") opacity = 0;
    axis.current?.setCamera(zoom, opacity);
    const busy = t.phase !== "idle";
    if (busy !== movingRef.current) {
      movingRef.current = busy;
      setMoving(busy);
    }
  }, []);

  const onTap = useCallback(() => setLookRef.current?.({ seed: newSeed() }), []);

  // ---------- keyboard: the picker ----------
  useEffect(() => {
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // The axis owns the arrows while it has focus (React listens on the document too, so stopPropagation can't).
      if (e.target.closest?.(".hd-axis")) return;
      const n = parseInt(e.key, 10);
      const i = indexRef.current;
      if (n >= 1 && n <= VARIANTS.length) select(n - 1);
      else if (e.key === "ArrowRight") select((i + 1) % VARIANTS.length);
      else if (e.key === "ArrowLeft") select((i - 1 + VARIANTS.length) % VARIANTS.length);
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

      <Axis ref={axis} knobs={axisKnobs} start={2022} disabled={moving} onTravel={onTravel} onTap={onTap} />

      <Picker names={VARIANTS.map((v) => v.name)} current={index} onSelect={select} />
      <Rail saved={saved} onApply={(entry) => (apply(entry.config), say("Applied"))} />
      {/* On a phone the panel starts collapsed, below the picker instead of under it. */}
      <Leva
        collapsed={window.innerWidth < 640}
        titleBar={window.innerWidth < 900 ? { position: { x: 0, y: 56 } } : true}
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
          </button>
        );
      })}
    </nav>
  );
}

function Picker({ names, current, onSelect }) {
  const highlight = useRef(null);
  const items = useRef([]);
  const [ready, setReady] = useState(false);

  const move = useCallback(() => {
    const el = items.current[current];
    if (!el || !highlight.current) return;
    highlight.current.style.width = `${el.offsetWidth}px`;
    highlight.current.style.transform = `translateX(${el.offsetLeft}px)`;
  }, [current]);

  useLayoutEffect(move, [move]);
  useEffect(() => {
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [move]);
  // The slide turns on only after first paint, so load doesn't animate.
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <nav className="proto-picker" data-position="top" data-ready={ready ? "" : undefined} aria-label="Prototype variants">
      <span ref={highlight} className="proto-picker-highlight" aria-hidden="true" />
      {names.map((name, i) => (
        <button
          key={name}
          ref={(el) => (items.current[i] = el)}
          type="button"
          className="proto-picker-item"
          data-active={i === current ? "" : undefined}
          aria-current={i === current ? "true" : undefined}
          onClick={() => onSelect(i)}
        >
          {name}
        </button>
      ))}
    </nav>
  );
}
