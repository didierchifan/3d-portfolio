"use client";
// The Macintosh lab: the homepage as it ships (its field, axis and name, from its config.json), with
// the Mac standing on the axis over the needle. A disk stands over each era; the one the axis rests on
// goes into the Mac's drive and its era comes up on the screen. Tap the screen, tap an era or press
// Enter and the camera dives in. Knobs tune it; S saves look.json.

import { button, folder, LevaPanel, useControls, useCreateStore } from "leva";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { STATIONS } from "@/app/components/time-travel/stations";
import { createDither } from "@/app/components/home/core";
import { BEAMS, TRAVEL, TUNNEL, createTravel } from "@/app/components/home/travel";
import Axis, { AXIS } from "@/app/components/home/Axis";
import Name from "@/app/components/home/Name";
import { DOT } from "@/app/components/home/dot";
import { OPENING } from "@/app/components/home/opening";
import { mono } from "@/app/components/home/font";
import { DEFAULT_LOOK as FIELD_DEFAULT, LOOK_KEYS, VARIANTS, fill, pick } from "@/app/components/home/settings";
import HOME from "@/app/components/home/config.json";
import "@/app/components/home/home.css";

import { createMac } from "@/app/components/mac/mac";
import { FLAT, GROUPS, freshSeed, normalizeLook, randomLook, toLook, toValues } from "@/app/components/mac/look";
import { isNarrow, loadShot } from "./shots";
import "./lab.css";

/** The year the axis opens on, as on "/". */
const START_YEAR = 2022;
const TITLES = { stage: "Stage", body: "Body", screen: "Screen", disk: "Disks", dive: "Dive" };
/** An era instance on the axis ("/punctoranj@1" when it loops) → its station's path. */
const pathOf = (key) => key?.split("@")[0] ?? null;
const keyOf = (look) => JSON.stringify(normalizeLook(look));
const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The homepage's field, axis and name settings, read the way Home.jsx reads them. */
function homepage() {
  const look = { ...FIELD_DEFAULT, ...pick(HOME.look, LOOK_KEYS) };
  const variant = VARIANTS.find((v) => v.name === HOME.variant) ?? VARIANTS[0];
  const folders = { dot: DOT, travel: TRAVEL, tunnel: TUNNEL, beams: BEAMS, opening: OPENING };
  return {
    look,
    variant,
    params: fill(variant.controls, HOME.pointer),
    knobs: Object.fromEntries(Object.entries(folders).map(([name, schema]) => [name, fill(schema, HOME[name])])),
    axis: fill(AXIS, HOME.axis),
  };
}

// The panel: Preview first (lab only, never saved), then one folder per part of the look. Every row is
// always there (leva's layout breaks when rows come and go).
function schema(look, actions) {
  const folders = {
    Preview: folder({
      "dive in (enter)": button(() => actions.current.dive()),
      "back out (esc)": button(() => actions.current.back()),
      "new look (n)": button(() => actions.current.vary()),
      "previous look (⌫)": button(() => actions.current.undo()),
      "save (s)": button(() => actions.current.save()),
      scrubOn: { value: false, label: "hold the dive at…" },
      scrub: { value: 0.5, min: 0, max: 1, step: 0.001, label: "…this progress" },
      cruise: { value: false, label: "stay inside" },
      goToPage: { value: false, label: "go on to the era page" },
    }),
  };
  for (const group of GROUPS) {
    const rows = FLAT.filter((f) => f.group === group).map(({ key, flat, spec }) => [flat, { ...spec, value: look[group][key] }]);
    folders[TITLES[group]] = folder(Object.fromEntries(rows), { collapsed: group === "dive" });
  }
  return folders;
}

export default function Lab({ initialLook, initialSaved, lookPath }) {
  const router = useRouter();
  const start = useMemo(() => normalizeLook(initialLook), [initialLook]);
  const store = useCreateStore();
  const actions = useRef({});
  const [values, set] = useControls(() => schema(start, actions), { store });
  const [seed, setSeed] = useState(start.seed);
  const look = useMemo(() => toLook(values, seed), [values, seed]);
  const lookKey = JSON.stringify(look);
  const lookRef = useRef(look);
  lookRef.current = look;

  const [saved, setSaved] = useState(initialSaved);
  const [liveKey, setLiveKey] = useState(() => keyOf(start));
  const [toast, setToast] = useState(null);
  const history = useRef([]);

  const home = useMemo(homepage, []);
  const root = useRef(null);
  const fieldCanvas = useRef(null);
  const macCanvas = useRef(null);
  const axis = useRef(null);
  const nameRef = useRef(null);
  const mac = useRef(null);
  const travel = useRef(null);
  travel.current ??= createTravel();
  const progress = useRef(0);
  const [moving, setMoving] = useState(false);
  const movingRef = useRef(false);
  const [phase, setPhase] = useState("idle");
  const [era, setEra] = useState(() => STATIONS.find((s) => s.year === START_YEAR) ?? STATIONS[0]);
  const eraRef = useRef(era);
  eraRef.current = era;
  const [diskIn, setDiskIn] = useState(true);
  const loaded = useRef(null); // the path of the era whose disk is in the Mac
  const pending = useRef(null); // a dive waiting on a disk: an era's path, or "*" for whichever goes in
  const needle = useRef(era); // the era at the needle, as the axis says it
  const diskEvents = useRef({});

  // ---------- the field (the homepage's own, untouched) ----------
  const onFrame = useCallback((t, light) => {
    // the dive carries the axis toward the camera and fades it, as the homepage's trip does
    const p = progress.current;
    axis.current?.setCamera(1 + 1.6 * p * p, 1 - smoothstep(0.02, 0.3, p));
    axis.current?.light(light);
  }, []);
  useEffect(
    () => createDither({ canvas: fieldCanvas.current, variant: home.variant, look: home.look, params: home.params, knobs: home.knobs, travel: travel.current, onFrame }),
    [home, onFrame],
  );

  // the field's clearings under the name and the how-to line, as Home.jsx measures them
  useEffect(() => {
    const els = [axis.current?.hintEl?.(), nameRef.current].filter(Boolean);
    const boxOf = (el) =>
      el === nameRef.current ? { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight } : el.getBoundingClientRect();
    const measure = () => {
      home.knobs.boxes = els.map((el) => {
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
  }, [home]);

  // ---------- the Mac ----------
  useEffect(() => {
    const m = createMac({
      canvas: macCanvas.current,
      look: lookRef.current,
      field: { ink: home.look.ink, background: home.look.background, pixelSize: home.look.pixelSize, shape: home.look.shape },
      on: {
        frame: (p, ph) => {
          progress.current = p;
          const busy = ph !== "idle" || p > 0; // a held dive (Preview) counts: the name and hint step aside
          if (busy !== movingRef.current) {
            movingRef.current = busy;
            setMoving(busy);
          }
          setPhase((prev) => (prev === ph ? prev : ph));
        },
        navigate: (to) => router.push(to.path),
        rail: () => diskEvents.current.rail(),
        load: (key) => diskEvents.current.load(key),
        eject: (key) => diskEvents.current.eject(key),
      },
    });
    mac.current = m;
    return () => {
      m.destroy();
      mac.current = null;
    };
  }, [home, router]);

  useEffect(() => {
    mac.current?.setLook(look);
  }, [lookKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    mac.current?.preview({ scrub: values.scrubOn ? values.scrub : null, cruise: values.cruise, goToPage: values.goToPage });
  }, [values.scrubOn, values.scrub, values.cruise, values.goToPage]);

  /** Put an era on the screen (its screenshot loaded first, for the "page" contents). */
  const show = useCallback(async (to) => {
    const shot = await loadShot(to.path, isNarrow());
    if (eraRef.current.path !== to.path) return false;
    mac.current?.setContent({ era: to, shot });
    return true;
  }, []);
  useEffect(() => {
    show(era);
  }, [era, show]);

  // The era at the needle: the axis says it to screen readers (its .hd-sr line, "2022, A WebGL Story. …").
  useEffect(() => {
    const sr = root.current?.querySelector(".hd-sr");
    if (!sr) return;
    const read = () => {
      const text = sr.textContent ?? "";
      const at = STATIONS.find((s) => text.startsWith(`${s.year}, ${s.title}`));
      if (!at) return;
      needle.current = at;
      // with disks, the one in the drive says what's on the screen
      if (!lookRef.current.disk.show) setEra((e) => (e.path === at.path ? e : at));
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(sr, { childList: true, characterData: true, subtree: true });
    return () => mo.disconnect();
  }, []);

  // the disks off: back to the era at the needle (the screen may be asking for a disk)
  const disksOn = look.disk.show;
  useEffect(() => {
    if (disksOn) return;
    pending.current = null;
    setDiskIn(true);
    eraRef.current = needle.current;
    setEra(needle.current);
    show(needle.current);
  }, [disksOn, show]);

  const diveInto = useCallback(
    async (to) => {
      if (!mac.current || mac.current.phase !== "idle") return;
      // with disks, an era is only gone into once its disk is in: the dive waits for it
      if (lookRef.current.disk.show && loaded.current !== to.path) {
        pending.current = to.path;
        return;
      }
      pending.current = null;
      eraRef.current = to;
      setEra(to);
      await show(to);
      mac.current?.dive(to);
    },
    [show],
  );

  // The axis's own ways in (tap an era, Enter, Space): glide it under the needle, then dive.
  const onTravel = useCallback(
    (inst, glideTo) => {
      if (mac.current?.phase !== "idle") return;
      glideTo(inst.pos, () => diveInto(inst.s));
    },
    [diveInto],
  );

  // ---------- the disks ----------
  // Where each era's disk stands (over its title, client px), read off the axis every frame, and which
  // era the axis rests on: on the needle, and still for `settle` ms.
  const railState = useRef({ still: 0, lastKey: null, lastX: 0, t: 0 });
  diskEvents.current = {
    rail: () => {
      const r = railState.current;
      const now = performance.now();
      const dt = r.t ? now - r.t : 0;
      r.t = now;
      const W = window.innerWidth;
      const cx = W / 2;
      const items = [];
      let lift = null; // the line to the top of a title: the same for every era
      let at = null;
      for (const el of root.current?.querySelectorAll(".hd-axis .hd-era") ?? []) {
        const dot = el.querySelector(".hd-era__dot")?.getBoundingClientRect();
        if (!dot) continue;
        const y = dot.top + dot.height / 2;
        if (lift == null) {
          const title = el.querySelector(".hd-era__title")?.getBoundingClientRect();
          if (title?.height) lift = y - title.top;
        }
        const x = dot.left + dot.width / 2;
        // the axis fades out toward the sides (its mask, 14% each way): the disks with it
        const it = { key: el.dataset.era, x, y, fade: Math.min(1, Math.max(0, Math.min(x, W - x) / (0.14 * W))) };
        items.push(it);
        if (el.dataset.side === "now") at = it;
      }
      const rise = (lift ?? 0) + lookRef.current.disk.gap;
      for (const it of items) it.y -= rise;
      const centred = !!at && Math.abs(at.x - cx) < 1.5;
      r.still = centred && at.key === r.lastKey && Math.abs(at.x - r.lastX) < 0.25 ? r.still + dt : 0;
      r.lastKey = at?.key ?? null;
      r.lastX = at?.x ?? 0;
      return {
        items,
        settled: centred && r.still >= lookRef.current.disk.settle ? at.key : null,
        near: at && Math.abs(at.x - cx) < 40 ? at.key : null,
      };
    },
    // a disk is all the way in: its era comes up (and a dive waiting on it goes)
    load: (key) => {
      const to = STATIONS.find((s) => s.path === pathOf(key));
      if (!to) return;
      loaded.current = to.path;
      setDiskIn(true);
      eraRef.current = to;
      setEra(to);
      show(to);
      const p = pending.current;
      if (p === "*" || p === to.path) diveInto(to);
    },
    eject: () => {
      loaded.current = null;
      setDiskIn(false);
      if (lookRef.current.disk.between === "asks for a disk") mac.current?.setEmpty();
    },
  };

  // ---------- actions ----------
  actions.current = {
    // with disks and none in, the dive waits for the next one
    dive: () => (lookRef.current.disk.show && !loaded.current ? (pending.current = "*") : diveInto(eraRef.current)),
    back: () => mac.current?.back(),
    vary: () => {
      history.current.push(lookRef.current);
      history.current.splice(0, history.current.length - 30);
      const next = randomLook(lookRef.current, freshSeed());
      setSeed(next.seed);
      set(toValues(next));
    },
    undo: () => {
      const prev = history.current.pop();
      if (!prev) return setToast("No earlier look this visit");
      setSeed(prev.seed);
      set(toValues(prev));
    },
    apply: (item) => {
      history.current.push(lookRef.current);
      setSeed(item.look.seed);
      set(toValues(normalizeLook(item.look)));
    },
    save: async () => {
      const current = lookRef.current;
      navigator.clipboard?.writeText(JSON.stringify(current, null, 2)).catch(() => {});
      try {
        const res = await fetch("/lab/mac/save", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ look: current }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setSaved(data.saved);
        setLiveKey(keyOf(data.look));
        setToast(`Saved → ${data.path} · copied to clipboard`);
      } catch (error) {
        setToast(`Copied to clipboard, but saving failed: ${error.message}`);
      }
    },
  };

  // keys: N new look, ⌫ the previous one, S save, Esc back out (← → Enter Space are the axis's)
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
      const key = e.key.toLowerCase();
      if (key === "n") actions.current.vary();
      else if (key === "backspace") actions.current.undo();
      else if (key === "s") actions.current.save();
      else if (key === "escape") actions.current.back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // a handle for scripted captures
  useEffect(() => {
    window.macLab = { set: (partial) => set(partial), seed: (s) => setSeed(s), dive: () => actions.current.dive(), back: () => actions.current.back() };
    return () => delete window.macLab;
  }, [set]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(id);
  }, [toast]);

  // A tap (a press that doesn't move; a drag slides the axis): on the screen it dives, inside it backs
  // out, anywhere else on the field it rolls a new look. The axis and the panels keep their own, except
  // where the Mac stands in front of the axis: a press there is the Mac's.
  const press = useRef(null);
  const onPointerDown = (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const onMac = !!mac.current?.hitCase(e.clientX, e.clientY);
    const chrome = !!t?.closest(".lab-ui, [class*='leva-'], button") || (!!t?.closest(".hd-axis") && !onMac);
    press.current = { x: e.clientX, y: e.clientY, chrome };
  };
  const onPointerUp = (e) => {
    const p = press.current;
    press.current = null;
    if (!p || p.chrome || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 5 || e.button !== 0) return;
    const m = mac.current;
    if (!m) return;
    if (m.phase !== "idle") m.back();
    else if (m.hitScreen(e.clientX, e.clientY)) actions.current.dive();
    else actions.current.vary();
  };

  return (
    <div
      ref={root}
      className={`hd-root lab-mac ${mono.variable}`}
      data-needle-labels={look.stage.axisLabels ? undefined : "off"}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <canvas ref={fieldCanvas} className="hd-canvas" aria-hidden="true" />
      <canvas ref={macCanvas} className="lab-mac__canvas" aria-hidden="true" />
      <Name ref={nameRef} hidden={moving} knobs={home.knobs.dot} />
      <Axis ref={axis} knobs={home.axis} start={START_YEAR} disabled={moving} onTravel={onTravel} />

      <div className="lab-ui lab-panel">
        <LevaPanel store={store} fill={false} titleBar={{ title: "Macintosh", filter: false }} theme={{ sizes: { rootWidth: "320px", controlWidth: "150px" } }} />
      </div>

      <aside className="lab-ui lab-rail" aria-label="Saved looks">
        <p className="lab-rail__title">Saved</p>
        {saved.length === 0 ? (
          <p className="lab-rail__empty">Press S to keep one</p>
        ) : (
          saved.map((item) => (
            <button key={item.id} type="button" className="lab-rail__item" data-live={keyOf(item.look) === liveKey || undefined} onClick={() => actions.current.apply(item)}>
              <span className="lab-rail__swatch" style={{ background: item.look.screen?.phosphor }} />
              <span>{item.look.screen?.content}</span>
              <span className="lab-rail__seed">#{item.look.seed}</span>
              <time className="lab-rail__time">{time(item.savedAt)}</time>
            </button>
          ))
        )}
      </aside>

      <div className="lab-ui lab-hud">
        <p>
          <b>{era.year}</b> {era.title}
          {look.disk.show && !diskIn ? " · no disk" : ""} · seed {seed} · {phase}
          {lookKey === liveKey ? " · saved" : ""}
        </p>
        <p className="lab-hud__help">
          Drag or ← → for a year (its disk goes in) · tap the screen or Enter to go in · tap the field (N) for a new look, ⌫ the last one · S saves {lookPath}
        </p>
      </div>

      {toast && (
        <p className="lab-ui lab-toast" role="status">
          {toast}
        </p>
      )}
    </div>
  );
}
