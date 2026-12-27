"use client";

import "./booth.css";
import { PerformanceMonitor } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { type MutableRefObject, type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { TRAVELLING_ATTR } from "@/app/components/time-travel/ready";
import TravelReady from "@/app/components/time-travel/TravelReady";
import { setSpeed } from "../engine/beat";
import { type PhysicsConfig, normalizePhysics } from "../engine/config";
import { type DeckView, Engine, type PreparedRecord } from "../engine/engine";
import { normalizeMixer } from "../engine/mixer-config";
import { DECK_CHANNEL, HEADPHONES, type Headphones, type MixerControls, defaultControls } from "../engine/mixer-controls";
import type { VinylRecord } from "../engine/types";
import { DeckController, type DeckPort } from "../input/deck-controller";
import { RecordChanger } from "../input/record-changer";
import Booth, { type CameraPreset, type CrateState } from "../scene/Booth";
import { emptyFrame } from "../scene/frame";
import { disposeSharedTextures } from "../scene/Turntable";
import Coach from "./Coach";
import DeckControls from "./DeckControls";
import DeckDisplay, { type DisplayApi } from "./DeckDisplay";
import IntroScreen from "./IntroScreen";
import MixerPanel, { type MixerApi } from "./MixerPanel";
import ModeSwitch from "./ModeSwitch";
import { MODE_INFO, type Mode, introSeen, loadMode, markIntroSeen, saveMode, sleeveBpm } from "./modes";
import { type DeckInput, Readings } from "./readings";
import RotateHint from "./RotateHint";

/** What the lab reaches into a running booth with. */
export type BoothApi = {
  /** New platter physics, live: the engine and both controllers take them at once. */
  setPhysics: (physics: PhysicsConfig) => void;
};

type Props = {
  /** physics.json and mixer.json as saved; normalised here. */
  physics: unknown;
  mixer: unknown;
  /** The crate, front to back. */
  records: VinylRecord[];
  /** The top bar's first item: the site's crumbs on /dj-ing, the lab's title on /lab/dj/booth. */
  heading: ReactNode;
  /** Under the mixer's HTML panel (the lab's physics knobs). */
  panelExtra?: ReactNode;
  /** window.__booth for browser tests: the engine, the controllers, the frame, the scene. */
  probe?: boolean;
  apiRef?: MutableRefObject<BoothApi | null>;
};

type Action = "run" | "slow" | "push" | "faster" | "slower" | "hold" | "pfl";

/** Physical keys (KeyboardEvent.code), as on the bench. */
const KEYS: Record<string, [deck: 0 | 1, action: Action]> = {
  KeyS: [0, "run"],
  KeyA: [0, "slow"],
  KeyD: [0, "push"],
  KeyW: [0, "faster"],
  KeyX: [0, "slower"],
  KeyQ: [0, "hold"],
  KeyE: [0, "pfl"],
  KeyK: [1, "run"],
  KeyJ: [1, "slow"],
  KeyL: [1, "push"],
  KeyI: [1, "faster"],
  Comma: [1, "slower"],
  KeyU: [1, "hold"],
  KeyO: [1, "pfl"],
};

/** Camera presets: id, label, the label's short form on a short screen, key. */
const PRESETS: [CameraPreset, string, string, string][] = [
  ["booth", "Booth", "Booth", "1"],
  ["deckA", "Deck A", "A", "2"],
  ["mixer", "Mixer", "Mixer", "3"],
  ["deckB", "Deck B", "B", "4"],
  ["crate", "Crate", "Crate", "5"],
  ["faderA", "Fader A", "Pitch A", "6"],
  ["faderB", "Fader B", "Pitch B", "7"],
];

const HELP: [string, string, string][] = [
  ["S", "K", "start / stop"],
  ["A", "J", "slow the platter (hold)"],
  ["D", "L", "push the platter (hold)"],
  ["W", "I", "pitch faster, 0.02% a press"],
  ["X", ",", "pitch slower, 0.02% a press"],
  ["Q", "U", "hold the record"],
  ["E", "O", "PFL on the deck's channel"],
];

const HEADPHONES_LABEL: Record<Headphones, string> = { off: "Off", "one-ear": "One ear", on: "On" };

/** As on the bench: deck A playing out on channel 2, deck B down and cued on channel 3. */
const START_CONTROLS: MixerControls = { ...defaultControls(), "ch2.volume": 1, "ch3.pfl": true };
/** The records already on the decks when the audio starts. */
const START_RECORDS = ["kiln", "concrete-bloom"] as const;
const DECK_NAME = ["A", "B"] as const;
const rpmLabel = (r: VinylRecord) => (r.rpm === 33 ? "33⅓" : "45");

/** How long the music takes to fade when a trip starts leaving the booth, seconds. */
const LEAVE_FADE = 0.45;

const IDLE: DeckPort = { send() {}, current: null };

/** A deck as the overlay's readings take it, this frame; null for a bare platter. */
function deckInput(engine: Engine, i: 0 | 1, controller: DeckController, view: DeckView | null): DeckInput | null {
  const current = engine.decks[i].current;
  if (!current || !view?.loaded) return null;
  const { record, peaks } = current;
  return {
    bpm: record.bpm,
    firstDownbeatSec: record.firstDownbeatSec,
    durationSec: peaks.frames / peaks.sampleRate,
    rpm: record.rpm,
    sec: view.sec,
    rate: view.rate,
    wp: view.wp,
    needle: view.needle,
    setSpeed: setSpeed({ power: view.power, running: view.running, speed: controller.switches.speed, pitch: controller.pitch }, record.rpm),
    handsOn: controller.handsOn,
  };
}

const typing = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === "SELECT" || el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" && !["range", "checkbox", "button", "radio"].includes((el as HTMLInputElement).type);
};

/** A phone or tablet: a finger for a pointer, a GPU to spare. */
const touchFirst = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

/**
 * The booth: two MK7s, the WARM4 and the record crate in 3D, played with the hands on the records, the
 * platters, the arms, the faders and the mixer's knobs, over an engine where nothing is synced. Records
 * come out of the crate onto a deck (the record selects are its keyboard twin); the mixer's HTML panel is
 * the 3D mixer's keyboard and screen-reader twin (M). The intro picks one of three modes, which only
 * change what the overlay shows: nothing in Professional, live BPM in "Wanna be DJ", the CDJ-style
 * display and hints in "You're not a DJ".
 *
 * Nothing is fetched before Start but this code: the records' audio and peaks load once the audio has
 * started, and everything is let go when the booth unmounts.
 */
export default function DjBooth({ physics, mixer, records, heading, panelExtra, probe: withProbe = false, apiRef }: Props) {
  const initial = useMemo(() => normalizePhysics(physics), [physics]);
  const mixerConfig = useMemo(() => normalizeMixer(mixer), [mixer]);
  const physicsRef = useRef<PhysicsConfig>(initial);
  const [engine, setEngine] = useState<Engine | null>(null);
  const engineRef = useRef<Engine | null>(null);
  engineRef.current = engine;
  const [controllers, setControllers] = useState<[DeckController, DeckController]>(() => [
    new DeckController(IDLE, initial),
    new DeckController(IDLE, initial),
  ]);
  const controllersRef = useRef(controllers);
  controllersRef.current = controllers;
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState<CameraPreset>("booth");
  const [headphones, setHeadphones] = useState<Headphones>("one-ear");
  // the 3D mixer is the mixer: its HTML panel waits closed (M), still in reach of Tab
  const [mixerOpen, setMixerOpen] = useState(false);
  const [help, setHelp] = useState(false);
  // on a short screen everything but the camera folds into one menu
  const [more, setMore] = useState(false);
  const moreId = useId();
  const frame = useRef(emptyFrame());
  // how much the overlay shows: chosen on the intro, changeable at any time, never touching the sound
  const [mode, setModeState] = useState<Mode>(loadMode);
  const setMode = useCallback((next: Mode) => {
    setModeState(next);
    saveMode(next);
  }, []);
  const info = MODE_INFO[mode];
  // whatever the readout said was said in the old mode
  useEffect(() => {
    const el = readoutEl.current;
    if (!el) return;
    el.textContent = "";
    el.dataset.on = "0";
  }, [mode]);
  const [introDone, setIntroDone] = useState(introSeen);
  const finishIntro = useCallback(() => {
    markIntroSeen();
    setIntroDone(true);
  }, []);
  // the overlay's readings, worked out once per frame; the display draws them
  const [readings] = useState(() => new Readings());
  const displayApi = useRef<DisplayApi | null>(null);
  const registerDisplay = useCallback((api: DisplayApi | null) => {
    displayApi.current = api;
  }, []);
  const [displayHeight, setDisplayHeight] = useState(0);
  // the crate: the record lifted to look at, the one held up, and the changer that puts records on decks
  const [peek, setPeek] = useState<string | null>(null);
  const [presented, setPresented] = useState<string | null>(null);
  const [changer, setChanger] = useState<RecordChanger<PreparedRecord> | null>(null);
  const [, setRecordsVersion] = useState(0);
  const bumpRecords = useCallback(() => setRecordsVersion((n) => n + 1), []);
  const mixerApi = useRef<MixerApi | null>(null);
  // a phone renders at most 1.5× with softer shadows, and drops to 1× if its frames run late
  const [lite] = useState(touchFirst);
  const [dpr, setDpr] = useState<number>(() => (typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2)));
  // the context stopped by something other than us (an iOS call, Siri, a locked screen): say so
  const [paused, setPaused] = useState(false);

  // the camera keeps the decks clear of the HUD: its height is measured, not guessed (it wraps on narrow screens)
  const hud = useRef<HTMLElement>(null);
  const [hudBottom, setHudBottom] = useState(120);
  useEffect(() => {
    const el = hud.current;
    if (!el) return;
    const measure = () => setHudBottom(Math.round(el.offsetTop + el.offsetHeight));
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, []);
  // and clear of the time axis, which the scene runs under (the floor; none in the lab)
  const floorEl = useRef<HTMLDivElement>(null);
  const [floor, setFloor] = useState(0);
  useEffect(() => {
    const el = floorEl.current;
    if (!el) return;
    const measure = () => setFloor(el.offsetHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, []);
  const insets = useMemo(
    () => ({ top: hudBottom + 12, right: 16, bottom: floor + (displayHeight ? displayHeight + 24 : 16), left: 16 }),
    [hudBottom, displayHeight, floor]
  );

  // what a mixer knob reads while it turns: written straight into the DOM, not React state
  const readoutEl = useRef<HTMLParagraphElement>(null);
  const readoutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onReadout = useCallback((text: string | null) => {
    const el = readoutEl.current;
    if (!el) return;
    if (readoutTimer.current) clearTimeout(readoutTimer.current);
    if (text) {
      el.textContent = text;
      el.dataset.on = "1";
    } else
      readoutTimer.current = setTimeout(() => {
        el.dataset.on = "0";
        // once faded, gone: a hidden "126 BPM" must not outlive a switch to Professional
        readoutTimer.current = setTimeout(() => (el.textContent = ""), 300);
      }, 700);
  }, []);
  useEffect(
    () => () => {
      if (readoutTimer.current) clearTimeout(readoutTimer.current);
    },
    []
  );
  const cycleHeadphones = useCallback(() => setHeadphones((state) => HEADPHONES[(HEADPHONES.indexOf(state) + 1) % HEADPHONES.length]), []);

  // the lab's handle on the physics
  useEffect(() => {
    if (!apiRef) return;
    apiRef.current = {
      setPhysics(next) {
        physicsRef.current = next;
        engineRef.current?.setPhysics(next);
        for (const c of controllersRef.current) c.setPhysics(next);
      },
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef]);

  // a handle for browser tests: the engine, the controllers, the frame
  const probe = useRef<Record<string, unknown>>({});
  useEffect(() => {
    if (!withProbe) return;
    const handle = Object.assign(probe.current, { engine, controllers, frame, changer, readings, mode });
    const w = window as unknown as { __booth?: unknown };
    w.__booth = handle;
    return () => {
      if (w.__booth === handle) delete w.__booth;
    };
  }, [withProbe, engine, controllers, changer, readings, mode]);

  // a Start still deciding when the visitor leaves must not leave an AudioContext behind
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const start = async () => {
    if (starting || engine) return;
    setStarting(true);
    setError(null);
    try {
      // Engine.start creates the AudioContext before its first await: still inside this click
      const started = await Engine.start({ physics: physicsRef.current, mixer: mixerConfig, controls: START_CONTROLS, headphones });
      if (!alive.current) {
        started.close();
        return;
      }
      const next: [DeckController, DeckController] = [
        new DeckController(started.decks[0], physicsRef.current),
        new DeckController(started.decks[1], physicsRef.current),
      ];
      next.forEach((c) => c.sync());
      setControllers(next);
      setChanger(new RecordChanger<PreparedRecord>(started.decks, next, (e) => setError(e.message)));
      setEngine(started);
      START_RECORDS.forEach((id, i) => {
        const record = records.find((r) => r.id === id);
        if (record) started.decks[i].load(record).catch((e: Error) => alive.current && setError(e.message));
      });
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      if (alive.current) setStarting(false);
    }
  };
  // the tab, iOS interruptions, a full close when the page goes away
  useEffect(() => {
    if (!engine) return;
    const off = engine.installLifecycle();
    const ctx = engine.context;
    const check = () => setPaused(ctx.state !== "running" && ctx.state !== "closed" && document.visibilityState === "visible");
    // a resume the browser refused shows up a moment later, not as an event
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(check, 600);
    };
    ctx.addEventListener("statechange", later);
    document.addEventListener("visibilitychange", later);
    return () => {
      clearTimeout(timer);
      ctx.removeEventListener("statechange", later);
      document.removeEventListener("visibilitychange", later);
      off();
      engine.close();
    };
  }, [engine]);
  useEffect(() => () => disposeSharedTextures(), []);

  // a trip leaving the booth: the music fades while the screen goes, and comes back if the trip is called off
  useEffect(() => {
    if (!engine) return;
    const root = document.documentElement;
    let leaving = root.hasAttribute(TRAVELLING_ATTR);
    const observer = new MutationObserver(() => {
      const now = root.hasAttribute(TRAVELLING_ATTR);
      if (now === leaving) return;
      leaving = now;
      engine.fade(now ? 0 : 1, now ? LEAVE_FADE : 0.15);
    });
    observer.observe(root, { attributes: true, attributeFilter: [TRAVELLING_ATTR] });
    return () => observer.disconnect();
  }, [engine]);

  useEffect(() => {
    engine?.mixer.setHeadphones(headphones);
  }, [engine, headphones]);

  // a record arriving or leaving sends that deck's arm home; the crate and the selects follow every move
  useEffect(() => {
    if (!engine) return;
    const offs = engine.decks.map((deck, i) => {
      let id = deck.current?.record.id ?? null;
      return deck.subscribe(() => {
        const now = deck.current?.record.id ?? null;
        if (now !== id) {
          id = now;
          controllers[i].recordChanged();
        }
        bumpRecords();
      });
    });
    return () => offs.forEach((off) => off());
  }, [engine, controllers, bumpRecords]);
  useEffect(() => {
    if (!changer) return;
    const off = changer.subscribe(bumpRecords);
    return () => {
      off();
      changer.dispose();
    };
  }, [changer, bumpRecords]);

  // where every record is, worked out again on each discrete change (React state is never per frame)
  const home = new Set(records.filter((r) => (changer ? changer.isHome(r.id) : true)).map((r) => r.id));
  const deckOf = useCallback((id: string) => changer?.deckOf(id) ?? null, [changer]);
  const targets = [changer?.target(0) ?? null, changer?.target(1) ?? null] as const;
  const held = presented ? records.find((r) => r.id === presented) ?? null : null;

  /** A sleeve clicked in the crate: the crate opens at it; clicked again (it is open), it comes out. */
  const onPick = useCallback(
    (id: string) => {
      if (presented === id) return;
      if (presented) {
        setPresented(null);
        setPeek(id);
        return;
      }
      if (id !== (peek ?? records[0]?.id)) {
        setPeek(id);
        return;
      }
      if (!changer || changer.isHome(id)) setPresented(id);
    },
    [peek, presented, changer, records]
  );
  /** The wheel over the crate flips through the records, front to back. */
  const onBrowse = useCallback(
    (step: 1 | -1) => {
      setPresented(null);
      setPeek((current) => {
        // nothing picked yet: the crate stands open at the front record
        const at = Math.max(0, current ? records.findIndex((r) => r.id === current) : 0);
        const next = Math.min(records.length - 1, Math.max(0, at + step));
        return records[next]?.id ?? null;
      });
    },
    [records]
  );
  const crate: CrateState = useMemo(
    () => ({ home, deckOf, peek, presented, onPick, onBrowse, sleeveBpm: info.sleeveBpm }),
    // `home` is rebuilt on every render; its contents only change with the records version
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [[...home].join(), deckOf, peek, presented, onPick, onBrowse, info.sleeveBpm]
  );

  /**
   * Puts a record on a deck from wherever its sleeve is: held up, or in the crate (the selects). A held-up
   * sleeve drops back into its place as the record leaves it.
   */
  const change = (deck: 0 | 1, record: VinylRecord) => {
    if (!changer) return false;
    const from = presented === record.id ? "presented" : "slot";
    const ok = changer.request(deck, record, from, frame.current.views[deck]);
    if (ok && from === "presented") setPresented(null);
    return ok;
  };
  const choose = (deck: 0 | 1) => {
    if (held && change(deck, held)) setPreset(deck === 0 ? "deckA" : "deckB");
  };
  const onSelect = (deck: 0 | 1, id: string) => {
    const record = records.find((r) => r.id === id);
    if (record) change(deck, record);
  };

  const registerMixer = useCallback((api: MixerApi | null) => {
    mixerApi.current = api;
  }, []);

  // once per frame, after the decks are read at the moment being heard: meters, readings, the display
  const onFrame = useCallback(
    (time: number) => {
      const e = engineRef.current;
      if (!e) return;
      mixerApi.current?.frame(e.mixer.metersAt(time));
      const f = frame.current;
      const [c0, c1] = controllersRef.current;
      readings.update(f.dt, [deckInput(e, 0, c0, f.views[0]), deckInput(e, 1, c1, f.views[1])]);
      displayApi.current?.frame();
    },
    [readings]
  );

  // the keyboard: both decks at once, the camera, the panels
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (!e.repeat) {
        const camera = PRESETS.find(([, , , key]) => e.key === key);
        if (camera) {
          setPreset(camera[0]);
          return;
        }
        if (e.code === "KeyH") {
          cycleHeadphones();
          return;
        }
        if (e.code === "KeyM") {
          setMixerOpen((open) => !open);
          return;
        }
        if (e.key === "?") {
          setHelp((open) => !open);
          return;
        }
        if (e.key === "Escape") {
          setPresented(null);
          setPeek(null);
          setMore(false);
          return;
        }
      }
      const binding = KEYS[e.code];
      if (!binding) return;
      const [deck, action] = binding;
      const control = controllersRef.current[deck];
      e.preventDefault();
      if (action === "pfl") {
        const mixer = engineRef.current?.mixer;
        if (!e.repeat && mixer) {
          const id = `ch${DECK_CHANNEL[deck]}.pfl` as const;
          mixer.set(id, !mixer.controls[id]);
        }
        return;
      }
      if (action === "faster" || action === "slower") {
        control.stepPitch(action === "faster" ? 1 : -1);
        return;
      }
      if (e.repeat) return;
      if (action === "run") control.toggleRun(performance.now());
      else if (action === "slow") control.nudge(-1, performance.now());
      else if (action === "push") control.nudge(1, performance.now());
      else if (action === "hold") control.hold(true);
    };
    const up = (e: KeyboardEvent) => {
      const binding = KEYS[e.code];
      if (!binding) return;
      const [deck, action] = binding;
      const control = controllersRef.current[deck];
      if (action === "slow" || action === "push") control.nudge(0, performance.now());
      else if (action === "hold") control.hold(false);
    };
    const releaseAll = () => controllersRef.current.forEach((c) => c.releaseAll());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", releaseAll);
    };
  }, [cycleHeadphones]);

  // the short screen's menu closes on a tap anywhere else
  const moreEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more) return;
    const close = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && (moreEl.current?.contains(target) || (target as Element).closest?.("[data-more-toggle]"))) return;
      setMore(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [more]);

  const intro = !engine;

  return (
    <main
      className={`booth${mixerOpen ? "" : " booth--mixer-closed"}`}
      data-intro={intro ? "" : undefined}
      // the floor and the display under it: everything placed at the bottom sits above both
      style={{ "--dj-bottom": `calc(var(--dj-floor) + ${displayHeight ? displayHeight + 12 : 0}px)` } as React.CSSProperties}
    >
      <section className="booth-stage" aria-label="The booth: two Technics SL-1200MK7 turntables and an Ecler WARM4 mixer">
        <div className="booth-floor" ref={floorEl} aria-hidden="true" />
        <Canvas
          shadows
          dpr={dpr}
          camera={{ fov: 32, near: 0.01, far: 20, position: [0, 0.9, 0.8] }}
          onCreated={(state) => {
            if (withProbe) probe.current.three = state.get;
          }}
        >
          {/* a phone whose frames run late for a while: one step down in resolution */}
          {lite && <PerformanceMonitor onDecline={() => setDpr(1)} />}
          {/* under a trip's cover the scene mounts once the year holds still, then tells the trip it has drawn */}
          <TravelReady>
            <Booth
              engine={engine}
              controllers={controllers}
              frame={frame}
              preset={preset}
              mixerConfig={mixerConfig}
              initialControls={START_CONTROLS}
              records={records}
              crate={crate}
              changer={changer}
              headphones={headphones}
              onHeadphones={cycleHeadphones}
              onReadout={onReadout}
              knobValues={info.knobValues}
              insets={insets}
              onFrame={onFrame}
              lite={lite}
            />
          </TravelReady>
        </Canvas>

        <header className="booth-hud" ref={hud}>
          {heading}
          <div className="booth-card booth-seg booth-cameras" role="group" aria-label="Camera">
            {PRESETS.map(([id, label, short, key]) => (
              <button key={id} type="button" aria-pressed={preset === id} onClick={() => setPreset(id)} data-preset={id}>
                <span className="booth-long">{label}</span>
                <span className="booth-short" aria-hidden="true">
                  {short}
                </span>{" "}
                <kbd>{key}</kbd>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="booth-card booth-more-toggle"
            aria-expanded={more}
            aria-controls={moreId}
            onClick={() => setMore((open) => !open)}
            data-more-toggle=""
          >
            {more ? "Close" : "More"}
          </button>
          <div className="booth-more" id={moreId} ref={moreEl} data-open={more ? "1" : "0"}>
            <div className="booth-card booth-seg" role="group" aria-label="Headphones">
              <span className="booth-seg__label">
                Headphones <kbd>H</kbd>
              </span>
              {HEADPHONES.map((state) => (
                <button key={state} type="button" aria-pressed={headphones === state} onClick={() => setHeadphones(state)}>
                  {HEADPHONES_LABEL[state]}
                </button>
              ))}
            </div>
            <ModeSwitch mode={mode} onMode={setMode} />
            <div className="booth-card booth-records">
              {([0, 1] as const).map((i) => (
                <label key={i}>
                  <span>{DECK_NAME[i]}</span>
                  <select
                    value={targets[i]?.id ?? ""}
                    onChange={(e) => onSelect(i, e.target.value)}
                    disabled={!changer || changer.busy(i)}
                    aria-label={`Record on deck ${DECK_NAME[i]}`}
                  >
                    {!targets[i] && <option value="">—</option>}
                    {records.map((r) => {
                      const other = changer?.deckOf(r.id);
                      const away = other !== null && other !== undefined && other !== i;
                      return (
                        <option key={r.id} value={r.id} disabled={away || (!home.has(r.id) && targets[i]?.id !== r.id)}>
                          {r.title} ({r.rpm}){away ? ` · on ${DECK_NAME[other]}` : ""}
                        </option>
                      );
                    })}
                  </select>
                </label>
              ))}
            </div>
            <div className="booth-card booth-seg">
              <button type="button" aria-pressed={mixerOpen} onClick={() => setMixerOpen((o) => !o)}>
                Mixer <kbd>M</kbd>
              </button>
              <button type="button" aria-pressed={help} onClick={() => setHelp((o) => !o)}>
                Help <kbd>?</kbd>
              </button>
            </div>
          </div>
        </header>

        {help && (
          <aside className="booth-card booth-help" aria-label="How to play">
            <p>
              <strong>Record</strong> press to hold it, drag to cue or scratch. <strong>Platter edge</strong> drag against the
              spin to slow it, with it to push; or push the label.
            </p>
            <p>
              <strong>Arm</strong> drag it by the headshell and let go over the record to drop the needle. The cue lever lifts it
              and lowers it slowly. Let go off the record and it goes back to its rest.
            </p>
            <p>
              <strong>Pitch fader</strong> towards you is faster. Drag 1:1, Shift or a second finger for 10× finer, wheel 0.02%.
              Both 33 and 45 together: 78.
            </p>
            <p>
              <strong>Crate</strong> (5) click a sleeve to open the crate at it, click it again to take it out, then pick a deck. The arm goes
              home, the old record goes back in its sleeve, the new one is laid on the platter: drop the needle yourself. The
              wheel flips through the crate; Esc puts a record back. The A and B selects do the same from the keyboard.
            </p>
            {info.waveforms && (
              <p>
                <strong>Display</strong> both records scroll past the line in the middle, a mark on every beat and a stronger one
                on each downbeat. Matched tempos space the marks alike; in phase, they meet at the line. Below it: which deck to
                correct and which way. − and + zoom.
              </p>
            )}
            {info.bpmDecimals === 1 && (
              <p>
                <strong>BPM</strong> each deck&apos;s tempo as it plays: it follows the pitch fader and your nudges. It says
                nothing about where the beats are: line those up by ear.
              </p>
            )}
            <p>
              <strong>Mixer</strong> drag a knob up or down, Shift for 10× finer, wheel 1%. Double-click puts it back (not the
              channel volumes). Buttons latch; push a switch towards the side you want. Press the headphones behind the mixer
              to go off, one ear, on.
            </p>
            <table>
              <tbody>
                {HELP.map(([a, b, what]) => (
                  <tr key={what}>
                    <td>
                      <kbd>{a}</kbd> <kbd>{b}</kbd>
                    </td>
                    <td>{what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="booth-help__note">Tab reaches every deck control as a button or slider.</p>
          </aside>
        )}

        {intro && <IntroScreen mode={mode} onMode={setMode} onStart={start} starting={starting} error={error} />}
        {engine && error && <p className="booth-card booth-error booth-error--float">{error}</p>}
        {engine && paused && (
          <button type="button" className="booth-card booth-paused" onClick={() => engine.context.resume()}>
            Sound paused · tap to resume
          </button>
        )}

        {engine && mode !== "pro" && (
          <DeckDisplay
            mode={mode}
            engine={engine}
            controllers={controllers}
            frame={frame}
            readings={readings}
            records={[engine.decks[0].current?.record ?? null, engine.decks[1].current?.record ?? null]}
            register={registerDisplay}
            onHeight={setDisplayHeight}
          />
        )}
        {engine && mode !== "pro" && !introDone && <Coach mode={mode} onPreset={setPreset} onDone={finishIntro} />}

        {controllers.map((controller, i) => (
          <DeckControls
            key={i}
            name={i === 0 ? "A" : "B"}
            controller={controller}
            heard={() => frame.current.views[i]}
            pitchReadout={info.pitchReadout}
          />
        ))}
      </section>

      <aside className="booth-panel booth-mixer" aria-label="Mixer">
        {engine ? (
          <MixerPanel mixer={engine.mixer} config={mixerConfig} register={registerMixer} />
        ) : (
          <p className="booth-muted">The WARM4&apos;s panel appears once the audio has started.</p>
        )}
        {panelExtra}
      </aside>

      {held && (
        <div className="booth-card booth-held" role="dialog" aria-label={`${held.title}, out of the crate`}>
          <div className="booth-held__record">
            <span className="booth-held__dot" style={{ background: held.labelColor }} aria-hidden="true" />
            <div>
              <strong>{held.title}</strong>
              <span>
                {held.artist} · {rpmLabel(held)} RPM{info.sleeveBpm ? ` · ${sleeveBpm(held.bpm)}` : ""}
              </span>
            </div>
          </div>
          <div className="booth-held__decks" role="group" aria-label="Put it on">
            {([0, 1] as const).map((i) => (
              <button key={i} type="button" className="booth-primary" onClick={() => choose(i)} disabled={!changer || changer.busy(i)}>
                Deck {DECK_NAME[i]}
              </button>
            ))}
          </div>
          <button type="button" className="booth-held__back" onClick={() => setPresented(null)}>
            Put back <kbd>Esc</kbd>
          </button>
          {!changer && <p className="booth-muted">Start the audio first.</p>}
        </div>
      )}
      <p ref={readoutEl} className="booth-card booth-readout" role="status" aria-live="off" data-on="0" data-held={held ? "1" : "0"} />
      <RotateHint />
    </main>
  );
}
