"use client";
// /controls only (development): the homepage's leva panel, with the saved configs down the left. Every
// knob writes straight into the homepage's live settings (Home.jsx). "save" in Look writes config.json,
// which "/" ships, and adds it to saved.json's history; a saved entry applies with a click. 1–4 pick
// the pointer model.
import { useCallback, useEffect, useRef, useState } from "react";
import { Leva, button, useControls } from "leva";
import { SHAPES } from "./core";
import { BEAMS, TRAVEL, TUNNEL } from "./travel";
import { AXIS } from "./Axis";
import { DOT } from "./dot";
import { OPENING } from "./opening";
import { LOOK_KEYS, VARIANTS, pick } from "./settings";

/** The dev-only endpoint that writes config.json and saved.json (app/controls/save/route.js). */
const SAVE_URL = "/controls/save";
const LABELS = { square: "Squares", circle: "Circles", triangle: "Triangles", diamond: "Diamonds" };
const newSeed = () => Math.floor(Math.random() * 100000);

/** A leva folder over a plain object: each knob starts at the object's value and writes back into it, never re-rendering React. */
const transient = (schema, target) =>
  Object.fromEntries(Object.entries(schema).map(([k, c]) => [k, { ...c, value: target[k] ?? c.value, onChange: (v) => (target[k] = v) }]));

export default function Tweaks({ home, index, params }) {
  const { look, palettes, knobs } = home;
  // What the homepage holds as the panel mounts. leva remembers a folder's values from an earlier
  // mount (an earlier visit to /controls in this tab); these win over them.
  const [initial] = useState(() => home.snapshot());
  const indexRef = useRef(index);
  indexRef.current = index;

  // ---------- toast ----------
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(0);
  const say = useCallback((text, ms = 1600) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /** One panel section's values, as JSON on the clipboard. */
  const copyConfig = useCallback(
    (name, data) => {
      const done = navigator.clipboard?.writeText(JSON.stringify(data, null, 2)) ?? Promise.reject();
      done.then(
        () => say(`Copied ${name} config`),
        () => say(`Couldn't copy ${name}: clipboard blocked`, 2600),
      );
    },
    [say],
  );

  // ---------- saving ----------
  const [saved, setSaved] = useState([]);
  useEffect(() => {
    fetch(SAVE_URL)
      .then((r) => (r.ok ? r.json() : []))
      .then(setSaved)
      .catch(() => {});
  }, []);
  const save = useCallback(async () => {
    const config = home.snapshot();
    navigator.clipboard?.writeText(JSON.stringify(config, null, 2)).catch(() => {});
    try {
      const res = await fetch(SAVE_URL, {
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
  }, [home, say]);
  const saveRef = useRef(save);
  saveRef.current = save;

  // ---------- leva ----------
  // The pointer model, first in the panel (order -1 sorts it above every folder).
  const [, setPointer] = useControls(() => ({
    pointer: {
      value: VARIANTS[index].name,
      options: VARIANTS.map((v) => v.name),
      order: -1,
      onChange: (name, _path, { initial }) => {
        if (initial) return;
        const i = VARIANTS.findIndex((v) => v.name === name);
        if (i >= 0) home.select(i);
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
        const { ink, background } = palettes.current[v];
        setLookRef.current?.({ ink, background });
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
    pixelSize: { value: look.current.pixelSize, min: 2, max: 12, step: 1, label: "dot (px)", onChange: (v) => (look.current.pixelSize = v) },
    snap: { value: look.current.snap, label: "cell snap", onChange: (v) => (look.current.snap = v) },
    level: { value: look.current.level, min: -1.2, max: 0.2, step: 0.01, label: "field level", onChange: (v) => (look.current.level = v) },
    drift: { value: look.current.drift, min: 0, max: 0.4, step: 0.005, label: "drift", onChange: (v) => (look.current.drift = v) },
    "new seed": button(() => setLookRef.current?.({ seed: newSeed() })),
    "copy look": button(() => copyConfig("Look", { ...look.current, palettes: palettes.current })),
    save: button(() => saveRef.current()),
  }));
  setLookRef.current = setLook;

  const [, setAxis] = useControls("Axis", () => ({
    ...Object.fromEntries(
      Object.entries(AXIS).map(([k, c]) => [k, { ...c, value: home.axis.current[k], onChange: (v) => home.setAxis(k, v) }]),
    ),
    "copy axis": button(() => copyConfig("Axis", { ...home.axis.current })),
  }));
  const [, setDot] = useControls("Dot", () => ({
    ...transient(DOT, knobs.current.dot),
    "copy dot": button(() => copyConfig("Dot", { ...knobs.current.dot })),
  }));
  const [, setTravel] = useControls("Travel", () => ({
    ...transient(TRAVEL, knobs.current.travel),
    "copy travel": button(() => copyConfig("Travel", { ...knobs.current.travel })),
  }));
  const [, setTunnel] = useControls("Tunnel", () => ({
    ...transient(TUNNEL, knobs.current.tunnel),
    "copy tunnel": button(() => copyConfig("Tunnel", { ...knobs.current.tunnel })),
  }));
  // the phone's lock screen opening; "lock again" shows it here too, on any screen
  const [, setOpening] = useControls("Opening", () => ({
    ...transient(OPENING, knobs.current.opening),
    "lock again": button(() => home.relock()),
    "copy opening": button(() => copyConfig("Opening", { ...knobs.current.opening })),
  }));
  // read only when Travel › ride is "beams"; always shown, so the panel keeps its layout
  const [, setBeams] = useControls("Beams", () => ({
    ...transient(BEAMS, knobs.current.beams),
    "copy beams": button(() => copyConfig("Beams", { ...knobs.current.beams })),
  }));

  // ---------- keeping the panel in step with the homepage ----------
  const setVariantRef = useRef(null);
  const mirror = useCallback(
    (c) => {
      if (c.look) setLook(pick(c.look, LOOK_KEYS));
      if (c.axis) setAxis(pick(c.axis, AXIS));
      if (c.dot) setDot(pick(c.dot, DOT));
      if (c.travel) setTravel(pick(c.travel, TRAVEL));
      if (c.tunnel) setTunnel(pick(c.tunnel, TUNNEL));
      if (c.beams) setBeams(pick(c.beams, BEAMS));
      if (c.opening) setOpening(pick(c.opening, OPENING));
      // another model's knobs load as its folder mounts (VariantControls)
      if (c.pointer && c.variant === VARIANTS[indexRef.current].name) setVariantRef.current?.(c.pointer);
    },
    [setLook, setAxis, setDot, setTravel, setTunnel, setBeams, setOpening],
  );
  home.mirror.current = mirror;
  // After leva's own mount (which hands its remembered values to the homepage): the homepage's values.
  useEffect(() => {
    mirror(initial);
    return () => (home.mirror.current = null);
  }, [mirror, initial, home]);

  // ---------- keyboard: 1–4 pick the pointer model; the arrows belong to the axis ----------
  useEffect(() => {
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= VARIANTS.length) home.select(n - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [home]);

  return (
    <>
      <VariantControls key={index} variant={VARIANTS[index]} params={params} setRef={setVariantRef} onCopy={copyConfig} />
      <Rail saved={saved} onApply={(entry) => (home.apply(entry.config), say("Applied"))} />
      {/* On a phone the panel starts collapsed, under the name. */}
      <Leva collapsed={window.innerWidth < 640} titleBar={window.innerWidth <= 640 ? { position: { x: 0, y: 162 } } : true} />
      <div className="hd-toast" data-show={toast ? "" : undefined} role="status">
        {toast ?? ""}
      </div>
    </>
  );
}

/** The pointer model's own folder, remounted with each model. */
function VariantControls({ variant, params, setRef, onCopy }) {
  const [truth] = useState(() => ({ ...params }));
  const [, set] = useControls(variant.name, () => ({
    ...transient(variant.controls, params),
    [`copy ${variant.name.toLowerCase()}`]: button(() => onCopy(variant.name, { ...params })),
  }));
  setRef.current = (values) => set(pick(values, variant.controls));
  // leva remembers this folder's values from its last mount; the homepage's win
  useEffect(() => set(pick(truth, variant.controls)), [set, truth, variant]);
  return null;
}

function Rail({ saved, onApply }) {
  return (
    <nav className="hd-rail" aria-label="Saved configs">
      <span className="hd-rail-title">Saved</span>
      {saved.length === 0 && <span className="hd-rail-empty">Nothing yet: “save” in Look.</span>}
      {saved.map((entry, i) => {
        const time = new Date(entry.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return (
          <button key={entry.id} type="button" className="hd-rail-item" onClick={() => onApply(entry)}>
            {saved.length - i}. {time} · {entry.config.variant} · {entry.config.look?.shape} · #{entry.config.look?.seed}
            {entry.config.travel?.ride === "beams" ? ` · beams (${entry.config.beams?.style ?? "glow"})` : ""}
          </button>
        );
      })}
    </nav>
  );
}
