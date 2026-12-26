"use client";
// The homepage: the Macintosh standing on the time axis over the dithered field. A disk sits on each
// era; the one the axis is sent to flies into the Mac's drive and its era comes up on the screen. Tap
// the screen, tap an era or press Enter and the camera dives into the screen, then on to the era's page.
// Phones open locked (home/lock.js): slid, the axis and the Mac come in.
//
// Every setting is a file. The field, axis and name are the dithered homepage's (home/config.json,
// tuned at /controls in development); the Mac and its disks are look.json, tuned at /mac-lab, which
// mounts this with its panel (`look` live, `preview`, and its own chrome as children).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";

import { STATIONS } from "@/app/components/time-travel/stations";
import { createDither } from "@/app/components/home/core";
import { BEAMS, TRAVEL, TUNNEL, createTravel } from "@/app/components/home/travel";
import Axis, { AXIS, TOUCH } from "@/app/components/home/Axis";
import Name from "@/app/components/home/Name";
import { DOT } from "@/app/components/home/dot";
import { OPENING } from "@/app/components/home/opening";
import { mono } from "@/app/components/home/font";
import { useLock } from "@/app/components/home/lock";
import { DEFAULT_LOOK as FIELD_DEFAULT, LOOK_KEYS, VARIANTS, fill, pick } from "@/app/components/home/settings";
import HOME from "@/app/components/home/config.json";
import "@/app/components/home/home.css";

import { createMac } from "./mac";
import { arrive } from "./arrive";
import { holdPresses, holdingPresses, releasePresses } from "./busy";
import { createLive } from "./live";
import { homecoming } from "./back";
import { normalizeLook } from "./look";
import LOOK from "./look.json";
import { isNarrow, loadShot } from "./shots";
import "./mac.css";

// The lock screen's slide: fetched only when a phone is locked.
const Unlock = dynamic(() => import("@/app/components/home/Unlock"), { ssr: false });

/** The look the homepage ships. */
export const SHIPPED_LOOK = normalizeLook(LOOK);
/** The dive goes on to the era's page. */
const LIVE = { scrub: null, cruise: false, goToPage: true };
/** The year the axis opens on (back from an era's page, that era's). */
const START_YEAR = 2022;
/** Back from an era's page, how long its picture on the Mac's screen may take to load before the Mac comes out. */
const SHOT_WAIT = 1200;
/** An era instance on the axis ("/punctoranj@1" when it loops) → its station's path. */
const pathOf = (key) => key?.split("@")[0] ?? null;
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The dithered homepage's field, axis and name settings, read the way Home.jsx reads them. */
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

/**
 * @param look      the Mac's look (look.js), live in the lab; the shipped one by default
 * @param preview   the lab's hold on the dive: { scrub, cruise, goToPage }; by default it goes on to the page
 * @param apiRef    filled with { dive, back, relock, state } for the lab
 * @param className, children   the lab's class and chrome (mark its controls data-ui: a tap there isn't the Mac's)
 */
export default function MacHome({ look = SHIPPED_LOOK, preview = LIVE, apiRef = null, className = "", children = null }) {
  const router = useRouter();
  const lookKey = JSON.stringify(look);
  const lookRef = useRef(look);
  lookRef.current = look;
  const previewRef = useRef(preview);
  previewRef.current = preview;
  const navigated = useRef(false); // on to a page: arrive.js has the presses held meanwhile (busy.js)

  const home = useMemo(homepage, []);
  // Back from an era's page: the homepage opens on that era, its disk in the Mac, and comes out of the
  // Mac's screen (back.js), unless motion is reduced.
  const [ret] = useState(homecoming);
  const [pullsOut] = useState(() => !!ret && look.dive.out > 0 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const root = useRef(null);
  const fieldCanvas = useRef(null);
  const macCanvas = useRef(null);
  const axis = useRef(null);
  const nameRef = useRef(null);
  const gate = useRef(null);
  const mac = useRef(null);
  const live = useRef(null); // the era's page itself, loaded once a trip is asked for (live.js)
  const travel = useRef(null);
  travel.current ??= createTravel();
  const progress = useRef(pullsOut ? 1 : 0); // the dive's, 0 at rest (back from a page, it starts inside)
  const [moving, setMoving] = useState(pullsOut);
  const movingRef = useRef(pullsOut);
  const [era, setEra] = useState(() => ret?.from ?? STATIONS.find((s) => s.year === START_YEAR) ?? STATIONS[0]);
  const eraRef = useRef(era);
  eraRef.current = era;
  const loaded = useRef(null); // the path of the era whose disk is in the Mac
  const loadedIn = useRef({ key: null, at: 0 }); // …its axis key, and when it went in
  const pending = useRef(null); // a dive waiting on a disk: an era's path, or "*" for whichever goes in
  const needle = useRef(era); // the era at the needle, as the axis says it
  const diskEvents = useRef({});

  // ---------- the lock screen (phones) ----------
  const { lock, gated, round, unlock, relock } = useLock(nameRef, () => home.knobs, { open: !!ret });

  // back from a page, the axis waits out of sight from the first paint, as it is at the end of a dive
  // (at its own scale: the Mac lays the disks out from its dots before the field's frames take it over)
  useLayoutEffect(() => {
    if (pullsOut) axis.current?.setCamera(1, 0);
  }, [pullsOut]);

  // ---------- the field (the dithered homepage's own) ----------
  const onFrame = useCallback((t, light) => {
    // the dive carries the axis toward the camera and fades it, as the homepage's trip did
    const p = progress.current;
    axis.current?.setCamera(1 + 1.6 * p * p, 1 - smoothstep(0.02, 0.3, p));
    axis.current?.light(light);
  }, []);
  // phones picture the page from outside the field's loop (the slide's glass): its canvas keeps its last frame
  const [readable] = useState(() => window.matchMedia(TOUCH).matches);
  useEffect(
    () => createDither({ canvas: fieldCanvas.current, variant: home.variant, look: home.look, params: home.params, knobs: home.knobs, travel: travel.current, onFrame, readable }),
    [home, onFrame, readable],
  );

  // the field's clearings under the name and the how-to line (the slide, while locked), as Home.jsx measures them
  useEffect(() => {
    const els = [gated ? gate.current : axis.current?.hintEl?.(), nameRef.current].filter(Boolean);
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
  }, [home, gated]);

  // ---------- the Mac ----------
  /** Put an era on the screen (its screenshot loaded first, for the "page" contents). */
  const show = useCallback(async (to) => {
    const shot = await loadShot(to.path, isNarrow());
    if (eraRef.current.path !== to.path) return false;
    mac.current?.setContent({ era: to, shot });
    return true;
  }, []);

  useEffect(() => {
    const m = createMac({
      canvas: macCanvas.current,
      look: lookRef.current,
      field: { ink: home.look.ink, background: home.look.background, pixelSize: home.look.pixelSize, shape: home.look.shape },
      on: {
        frame: (p, ph) => {
          progress.current = p;
          const busy = ph !== "idle" || p > 0; // a held dive (the lab's) counts: the name and hint step aside
          if (busy !== movingRef.current) {
            movingRef.current = busy;
            setMoving(busy);
          }
          // late in a dive on to the page the screen is the page, but a picture of it until it's live: the
          // watch, and presses held for the page (busy.js). Gone on to it, arrive.js lets them go; short of
          // that, or backing out, a tap is the dive's again
          if (ph === "gone") return;
          const pv = previewRef.current;
          const late = pv.goToPage && !pv.cruise && pv.scrub == null && ((ph === "in" && p >= lookRef.current.busy.from) || ph === "arrived");
          if (late) holdPresses({ ...lookRef.current.busy, cell: home.look.pixelSize });
          else releasePresses(false);
        },
        // the page on the screen (itself, or the dive's last frame) holds over the route change, then
        // dissolves into the page (arrive.js)
        navigate: (to, { live: shown } = {}) => {
          const d = lookRef.current.dive;
          const frame = shown ? live.current?.take() : null;
          if (!frame) live.current?.release();
          navigated.current = true;
          holdPresses({ ...lookRef.current.busy, cell: home.look.pixelSize }); // held already, unless the dive got here at once
          arrive({
            era: to,
            go: () => router.push(to.path),
            draw: (g, w, h) => mac.current?.snapshot(g, w, h),
            frame,
            background: home.look.background,
            hold: d.hold,
            seen: d.entrance === "at rest",
            lead: d.lead,
            pictureWait: d.pictures,
            reveal: d.reveal,
            style: d.resolve,
            cell: home.look.pixelSize,
          });
        },
        // backed out of the dive: the page it loaded goes
        back: () => live.current?.release(),
        // back from a page and out of the screen: the way back is over
        home: () => ret?.end(),
        rail: () => diskEvents.current.rail(),
        load: (key) => diskEvents.current.load(key),
        eject: (key) => diskEvents.current.eject(key),
      },
    });
    mac.current = m;
    const l = createLive();
    live.current = l;
    m.setLive(l);

    // Back from an era's page: the camera at the match, under the picture of the page left (the browser
    // holds it, and every animation frame, while the route changes). The era's own picture first, the
    // bits the page gives way to; then the Mac's first frame, drawn now, and out of the screen.
    let alive = true;
    let begun = false;
    if (ret && !ret.done) {
      if (pullsOut) {
        m.comeBack(ret.from);
        (async () => {
          await Promise.race([show(ret.from), new Promise((r) => setTimeout(r, SHOT_WAIT))]);
          if (!alive) return;
          begun = true;
          const snap = await ret.begin(() => m.paint());
          if (alive) m.pullOut(snap ? ret : null);
        })();
      } else ret.end();
    }
    return () => {
      alive = false;
      if (begun) ret.end();
      m.destroy();
      mac.current = null;
      l.destroy();
      live.current = null;
    };
  }, [home, router, ret, pullsOut, show]);


  useEffect(() => {
    mac.current?.setLook(lookRef.current);
  }, [lookKey]);

  // locked, the Mac waits out of sight with the axis
  useEffect(() => {
    mac.current?.setHidden(gated);
  }, [gated]);

  const { scrub, cruise, goToPage } = preview;
  useEffect(() => {
    mac.current?.preview({ scrub, cruise, goToPage });
  }, [scrub, cruise, goToPage]);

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
    eraRef.current = needle.current;
    setEra(needle.current);
    show(needle.current);
  }, [disksOn, show]);

  /** Starts loading an era's page for the end of the dive (live.js), unless the screen resolves into screenshots. */
  const prepareLive = (to) => {
    if (lookRef.current.dive.page === "live") live.current?.prepare(to);
  };

  const diveInto = useCallback(
    async (to) => {
      if (!mac.current || mac.current.phase !== "idle") return;
      // with disks, an era is only gone into once its disk is in: the dive waits for it
      if (lookRef.current.disk.show && loaded.current !== to.path) {
        pending.current = to.path;
        return;
      }
      pending.current = null;
      // its page starts loading now, the disk in and everything still: the Mac reads it before it dives
      // (a page starting while a disk flies would stop the disk for a moment)
      prepareLive(to);
      eraRef.current = to;
      setEra(to);
      router.prefetch(to.path);
      await show(to);
      mac.current?.dive(to);
    },
    [router, show],
  );

  // The axis's own ways in (tap an era, Enter, Space, the phone's travel button): glide it under the
  // needle, then dive.
  const onTravel = useCallback(
    (inst, glideTo) => {
      if (mac.current?.phase !== "idle") return;
      glideTo(inst.pos, () => diveInto(inst.s));
    },
    [diveInto],
  );

  // ---------- the disks ----------
  // The axis glides to an era (a key, a tap, a drag let go) only once that era's disk is in the Mac, and
  // a moment more: it holds still meanwhile, so no disk flies across another one sliding by.
  useEffect(() => {
    const a = axis.current;
    a?.gate?.((key) => {
      const k = lookRef.current.disk;
      if (!k.show || !key) return true;
      // an era too far off to be drawn has no disk to wait for yet: the axis goes, and waits once it's near
      if (!root.current?.querySelector(`.hd-axis .hd-era[data-era="${CSS.escape(key)}"]`)) return true;
      return loadedIn.current.key === key && performance.now() - loadedIn.current.at >= k.pause;
    });
    return () => a?.gate?.(null);
  }, []);

  // One disk at a time, in order: a press of ← → (or the phone's arrows) while a disk is still going in,
  // or the axis still gliding to it, waits its turn, so every era asked for gets its disk in, none
  // skipped. A press the other way takes back the last one waiting, or, none waiting, turns back at once.
  // (The axis steps from where it's sent, so without this, presses in a row skip eras.) Taps and drags
  // aren't queued: the newest one wins.
  const presses = useRef({ queue: [], dir: 0, replaying: false });
  const swapping = useCallback(() => {
    const target = axis.current?.getTarget?.();
    if (!target) return true; // mid-drag or coasting
    if (loadedIn.current.key !== target) return true; // its disk isn't in yet
    const dot = root.current?.querySelector(`.hd-axis .hd-era[data-era="${CSS.escape(target)}"] .hd-era__dot`)?.getBoundingClientRect();
    const at = root.current?.querySelector(".hd-axis__needle")?.getBoundingClientRect();
    return !dot || !at || Math.abs(dot.left + dot.width / 2 - (at.left + at.width / 2)) > 1.5; // still gliding
  }, []);
  useEffect(() => {
    const st = presses.current;
    const onPress = (e) => {
      if (st.replaying || !lookRef.current.disk.show) return;
      let dir = 0;
      if (e.type === "keydown") {
        if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
        dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      } else dir = e.target.closest?.(".hd-key--next") ? 1 : e.target.closest?.(".hd-key--prev") ? -1 : 0;
      if (!dir) return;
      const q = st.queue;
      if (!swapping() || (!q.length && dir !== st.dir)) {
        st.dir = dir; // goes through now
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      if (q.length && q.at(-1) !== dir) q.pop();
      else if (!(e.repeat && q.length) && q.length < 8) q.push(dir); // a held key keeps one waiting
    };
    window.addEventListener("keydown", onPress, true);
    window.addEventListener("click", onPress, true);
    return () => {
      window.removeEventListener("keydown", onPress, true);
      window.removeEventListener("click", onPress, true);
    };
  }, [swapping]);
  /** The next press waiting, once the last disk is in and the axis is there. */
  const nextPress = () => {
    const st = presses.current;
    if (!st.queue.length || swapping()) return;
    st.dir = st.queue.shift();
    st.replaying = true;
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: st.dir > 0 ? "ArrowRight" : "ArrowLeft", bubbles: true, cancelable: true }));
    st.replaying = false;
  };

  // Each era's disk sits on its dot (client px), read off the axis every frame, with the era the axis is
  // sent to, and where each dot will be once the axis has brought that era under the needle.
  diskEvents.current = {
    rail: () => {
      const W = window.innerWidth;
      const target = axis.current?.getTarget?.() ?? null;
      // the axis fades out toward the sides (its mask, 14% each way): the disks with it
      const fadeAt = (x) => Math.min(1, Math.max(0, Math.min(x, W - x) / (0.14 * W)));
      const at = root.current?.querySelector(".hd-axis__needle")?.getBoundingClientRect();
      const items = [];
      for (const el of root.current?.querySelectorAll(".hd-axis .hd-era") ?? []) {
        const dot = el.querySelector(".hd-era__dot")?.getBoundingClientRect();
        if (!dot) continue;
        const x = dot.left + dot.width / 2;
        items.push({ key: el.dataset.era, x, y: dot.top + dot.height / 2, fade: fadeAt(x) });
      }
      const tx = items.find((it) => it.key === target)?.x;
      const shift = tx == null || !at ? 0 : tx - (at.left + at.width / 2);
      for (const it of items) {
        it.endX = it.x - shift;
        it.endFade = fadeAt(it.endX);
      }
      if (presses.current.queue.length) setTimeout(nextPress, 0);
      return { items, target };
    },
    // a disk is in: its era comes up (and a dive waiting on it goes)
    load: (key) => {
      const to = STATIONS.find((s) => s.path === pathOf(key));
      if (!to) return;
      loaded.current = to.path;
      loadedIn.current = { key, at: performance.now() };
      eraRef.current = to;
      setEra(to);
      show(to);
      const p = pending.current;
      if (p === "*" || p === to.path) diveInto(to);
    },
    eject: (key) => {
      // a page loaded for a trip that went elsewhere goes with its disk
      if (live.current?.era?.path === pathOf(key) && !pending.current && mac.current?.phase === "idle") live.current.release();
      loaded.current = null;
      loadedIn.current = { key: null, at: 0 };
      if (lookRef.current.disk.between === "asks for a disk") mac.current?.setEmpty();
    },
  };

  // ---------- what the lab reaches ----------
  // with disks and none in, the dive waits for the next one
  const dive = () => {
    if (!lookRef.current.disk.show || loaded.current) return diveInto(eraRef.current);
    // none in: it waits for the next one
    pending.current = "*";
  };
  const back = () => mac.current?.back();
  // the way home, replayed from its own picture of the page (a real one, from an era's page, holds the
  // picture of the page left)
  const comeHome = () => {
    const m = mac.current;
    if (m?.phase !== "idle") return;
    m.comeBack(eraRef.current);
    m.pullOut(null);
  };
  if (apiRef) {
    apiRef.current = {
      dive,
      back,
      home: comeHome,
      relock,
      // for scripts: what is on the screen, which disk is in, the dive's phase
      state: () => ({ era: eraRef.current?.year, loaded: loaded.current, loadedKey: loadedIn.current.key, target: axis.current?.getTarget?.() ?? null, phase: mac.current?.phase ?? null, lock }),
    };
  }

  // Esc backs out of a dive (← → Enter Space are the axis's)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !e.metaKey && !e.ctrlKey && !e.altKey) mac.current?.back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // gone without going on to a page (the menu, say): nothing is held for one
  useEffect(
    () => () => {
      if (!navigated.current) releasePresses(false);
    },
    [],
  );

  // A tap (a press that doesn't move; a drag slides the axis): on the screen it dives, during a dive it
  // backs out. The axis and the lab's controls keep their own, except where the Mac stands in front of
  // the axis: a press there is the Mac's.
  const press = useRef(null);
  const onPointerDown = (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const onMac = !gated && !!mac.current?.hitCase(e.clientX, e.clientY);
    const chrome = gated || !!t?.closest("[data-ui], [class*='leva-'], button, .hd-unlock") || (!!t?.closest(".hd-axis") && !onMac);
    press.current = { x: e.clientX, y: e.clientY, chrome };
  };
  const onPointerUp = (e) => {
    const p = press.current;
    press.current = null;
    if (!p || p.chrome || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 5 || e.button !== 0) return;
    const m = mac.current;
    if (!m) return;
    // late in the dive, a tap is for the page (held: busy.js), not a way back (Esc and Back still are)
    if (m.phase !== "idle") {
      if (!holdingPresses()) m.back();
    }
    else if (m.hitScreen(e.clientX, e.clientY)) dive();
  };

  return (
    <div
      ref={root}
      className={`hd-root mac-home ${className} ${mono.variable}`}
      data-lock={lock ?? undefined}
      data-needle-labels={look.stage.axisLabels ? undefined : "off"}
      data-disks={look.disk.show ? "" : undefined}
      style={{ "--mac-disk": look.disk.size, "--mac-gap": `${look.disk.gap}px` }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <canvas ref={fieldCanvas} className="hd-canvas" aria-hidden="true" />
      <canvas ref={macCanvas} className="mac-home__canvas" aria-hidden="true" />
      <Name ref={nameRef} hidden={moving} knobs={home.knobs.dot} />
      <Axis ref={axis} knobs={home.axis} start={ret?.from.year ?? START_YEAR} disabled={moving || gated} onTravel={onTravel} />
      {/* `dark`: the slide's dark look (tailwind's darkMode is "selector"), whatever the phone's theme */}
      {lock && (
        <div ref={gate} className="hd-unlock dark">
          <Unlock key={round} onOpen={unlock} />
        </div>
      )}
      {children}
    </div>
  );
}
