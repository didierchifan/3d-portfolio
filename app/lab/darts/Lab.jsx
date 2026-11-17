"use client";

import { button, folder, LevaPanel, useControls, useCreateStore } from "leva";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { MM, SECTORS } from "@/app/isometric-room/darts/board";
import { timeAxisHeight } from "@/app/isometric-room/darts/camera";
import { drawBoard, numberFont } from "@/app/isometric-room/darts/drawBoard";
import { dartsLayout } from "@/app/isometric-room/darts/layout";
import { DEFAULT_LOOK, PALETTES, RANGES, normalizeLook } from "@/app/isometric-room/darts/look";
import HudView from "@/app/isometric-room/darts/hud/HudView";
import { viewModel } from "@/app/isometric-room/darts/hud/model";
import { freshSeed } from "@/app/isometric-room/darts/hud/random";
import { sampleState } from "@/app/isometric-room/darts/hud/sample";
import "@/app/isometric-room/darts/darts.css";
import "@/app/isometric-room/darts/hud/hud.css";
import "./lab.css";

const num = ([value, min, max], step, label) => ({ value, min, max, step, label });
const keyOf = (look) => JSON.stringify(normalizeLook(look));

// The panel, built from the look's ranges so a knob can't reach a broken render.
function schema(look, actions) {
  const { board, hand, ui } = look;
  const R = RANGES;
  return {
    Preview: folder({
      "new variation (n)": button(() => actions.current.vary()),
      "save (s)": button(() => actions.current.save()),
      screen: { value: "playing", options: ["setup", "playing", "callout", "over"] },
      players: { value: 2, options: { "1 player": 1, "2 players": 2 } },
      variant: { value: "any", options: ["any", "101", "301", "501"] },
      device: { value: "desktop", options: ["desktop", "phone"] },
      backdrop: { value: "wall", options: ["wall", "dark"] },
    }),
    Game: folder({
      accent: { value: ui.accent, label: "accent (outs)" },
      reticle: ui.reticle,
      flights1: { value: ui.players[0], label: "player 1 flights" },
      flights2: { value: ui.players[1], label: "player 2 flights" },
      outsOnBoard: { value: ui.outsOnBoard, label: "outs on board" },
    }),
    Board: folder({
      palette: { value: board.palette, options: [...Object.keys(PALETTES), "custom"] },
      black: board.colors.black,
      cream: board.colors.cream,
      red: board.colors.red,
      green: board.colors.green,
      wire: board.colors.wire,
      numbers: board.colors.numbers,
      border: board.colors.border,
      wireWidth: num([board.wire.width, ...R.board.wire.width.slice(1)], 0.05, "wire mm"),
      numberFont: { value: board.numbers.font, options: ["archivo", "inter"], label: "number face" },
      numberStretch: { value: board.numbers.stretch, options: ["condensed", "semi-condensed", "normal", "expanded"], label: "number width" },
      numberWeight: num([board.numbers.weight, ...R.board.numbers.weight.slice(1)], 100, "number weight"),
      numberSize: num([board.numbers.size, ...R.board.numbers.size.slice(1)], 0.5, "number mm"),
      numberTurn: { value: board.numbers.orientation, options: ["upright", "radial"], label: "numbers" },
      numberOffset: num([board.numbers.offset, ...R.board.numbers.offset.slice(1)], 0.5, "number nudge"),
    }),
    Cards: folder({
      cardPanel: { value: ui.cards.panel, label: "card" },
      cardOpacity: num([ui.cards.opacity, ...R.cards.opacity.slice(1)], 0.01, "card opacity"),
      cardStretch: num([ui.cards.stretch, ...R.cards.stretch.slice(1)], 1, "score width %"),
      cardRadius: num([ui.cards.radius, ...R.cards.radius.slice(1)], 1, "radius px"),
      cardHistory: num([ui.cards.history, ...R.cards.history.slice(1)], 1, "turns listed"),
    }),
    Hand: folder({
      free: num([hand.free, ...R.hand.free.slice(1)], 0.001, "free sway"),
      steady: num([hand.steady, ...R.hand.steady.slice(1)], 0.0005, "steadied sway"),
      scatter: num([hand.scatter, ...R.hand.scatter.slice(1)], 0.0002, "release scatter"),
    }),
  };
}

// knob values → a look, and back
function toLook(v, seed) {
  return normalizeLook({
    seed,
    board: {
      palette: v.palette,
      colors: { black: v.black, cream: v.cream, red: v.red, green: v.green, wire: v.wire, numbers: v.numbers, border: v.border },
      wire: { width: v.wireWidth },
      numbers: { font: v.numberFont, stretch: v.numberStretch, weight: v.numberWeight, size: v.numberSize, orientation: v.numberTurn, offset: v.numberOffset },
    },
    hand: { free: v.free, steady: v.steady, scatter: v.scatter },
    ui: {
      accent: v.accent,
      reticle: v.reticle,
      players: [v.flights1, v.flights2],
      outsOnBoard: v.outsOnBoard,
      cards: { panel: v.cardPanel, opacity: v.cardOpacity, stretch: v.cardStretch, radius: v.cardRadius, history: v.cardHistory },
    },
  });
}

function toValues(look) {
  const { board, hand, ui } = normalizeLook(look);
  return {
    palette: board.palette, ...board.colors,
    wireWidth: board.wire.width,
    numberFont: board.numbers.font, numberStretch: board.numbers.stretch, numberWeight: board.numbers.weight,
    numberSize: board.numbers.size, numberTurn: board.numbers.orientation, numberOffset: board.numbers.offset,
    free: hand.free, steady: hand.steady, scatter: hand.scatter,
    accent: ui.accent, reticle: ui.reticle, flights1: ui.players[0], flights2: ui.players[1], outsOnBoard: ui.outsOnBoard,
    cardPanel: ui.cards.panel, cardOpacity: ui.cards.opacity, cardStretch: ui.cards.stretch, cardRadius: ui.cards.radius, cardHistory: ui.cards.history,
  };
}

// The checkout's beds, outlined on the lab's board the way the room marks them.
function drawRoute(ctx, size, route, color) {
  const px = size / 2 / MM.board;
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(px, px);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.font = "700 11px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  route.forEach((label, step) => {
    ctx.lineWidth = step === 0 ? 2.6 : 1.6;
    ctx.globalAlpha = step === 0 ? 1 : 0.55;
    ctx.beginPath();
    if (label === "Bull" || label === "25") {
      ctx.arc(0, 0, label === "Bull" ? MM.bullseye : MM.bull, 0, Math.PI * 2);
    } else {
      const kind = label[0] === "T" ? "T" : label[0] === "D" ? "D" : "S";
      const n = Number(kind === "S" ? label : label.slice(1));
      const [inner, outer] = kind === "T" ? [MM.trebleIn, MM.trebleOut] : kind === "D" ? [MM.doubleIn, MM.doubleOut] : [MM.trebleOut, MM.doubleIn];
      const centre = ((-90 + SECTORS.indexOf(n) * 18) * Math.PI) / 180;
      const half = (9 * Math.PI) / 180;
      ctx.arc(0, 0, outer, centre - half, centre + half);
      ctx.arc(0, 0, inner, centre + half, centre - half, true);
      ctx.closePath();
    }
    ctx.stroke();
  });
  ctx.restore();
}

function BoardCanvas({ board, rect, route, accent }) {
  const ref = useRef(null);
  const [fontsIn, setFontsIn] = useState(0);
  useEffect(() => {
    document.fonts?.load(`${board.numbers.weight} 40px ${numberFont(board)}`).then(() => setFontsIn((n) => n + 1)).catch(() => {});
  }, [board]);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const size = Math.round(rect.size * ratio);
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    drawBoard(ctx, size, board);
    if (route) drawRoute(ctx, size, route, accent);
  }, [board, rect.size, route, accent, fontsIn]);
  return (
    <canvas
      ref={ref}
      className="lab-board"
      style={{ left: rect.x - rect.size / 2, top: rect.y - rect.size / 2, width: rect.size, height: rect.size }}
    />
  );
}

const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function Lab({ initialLook, initialSaved, lookPath }) {
  const start = useMemo(() => normalizeLook({ ...DEFAULT_LOOK, ...initialLook }), [initialLook]);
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
  const stageRef = useRef(null);
  const [stage, setStage] = useState(null);

  // a palette pick repaints the board's colours
  const lastPalette = useRef(values.palette);
  useEffect(() => {
    if (lastPalette.current === values.palette) return;
    lastPalette.current = values.palette;
    if (PALETTES[values.palette]) set(PALETTES[values.palette]);
  }, [values.palette, set]);

  // the stage's size, for the same layout the room uses
  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const measure = () => setStage({ width: element.clientWidth, height: element.clientHeight, axis: values.device === "phone" ? 72 : timeAxisHeight() });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [values.device]);

  const layout = stage && dartsLayout({ ...stage, phone: values.device === "phone" });
  const state = useMemo(
    () => sampleState(seed, { screen: values.screen, players: values.players, variant: values.variant === "any" ? undefined : Number(values.variant) }),
    [seed, values.screen, values.players, values.variant]
  );
  const view = useMemo(() => viewModel(state), [state]);
  const up = view.players?.find((p) => p.up);

  actions.current = {
    vary: () => setSeed(freshSeed()),
    apply: (item) => {
      setSeed(item.look.seed);
      set(toValues(item.look));
    },
    save: async () => {
      const current = lookRef.current;
      navigator.clipboard?.writeText(JSON.stringify(current, null, 2)).catch(() => {});
      try {
        const res = await fetch("/lab/darts/save", {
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

  // the HUD's own buttons move the preview along, as they would the game
  const hudActions = useMemo(
    () => ({
      start: () => set({ screen: "playing" }),
      rematch: () => {
        set({ screen: "playing" });
        setSeed(freshSeed());
      },
      openSetup: () => set({ screen: "setup" }),
      toggleMuted: () => {},
      leave: () => setToast("Leave goes back to the room"),
    }),
    [set]
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
      const key = e.key.toLowerCase();
      if (key === "n") actions.current.vary();
      else if (key === "s") actions.current.save();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // a handle for scripted captures: set knobs, pick a seed
  useEffect(() => {
    window.dartsLab = { set: (partial) => set(partial), seed: (next) => setSeed(next) };
    return () => delete window.dartsLab;
  }, [set]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(id);
  }, [toast]);

  // click the stage, not the HUD or the panel: a new variation
  const onStageClick = (e) => {
    if (!(e.target instanceof Element)) return;
    if (e.target.closest(".lab-ui, [class*='leva-'], .darts-panel, .darts-over-board, .darts-controls, .tt-axis")) return;
    actions.current.vary();
  };

  return (
    <div className="lab lab-darts" data-backdrop={values.backdrop} onClick={onStageClick}>
      <div ref={stageRef} className={`lab-stage ${values.device === "phone" ? "lab-stage--phone" : ""}`}>
        {layout && (
          <>
            <BoardCanvas board={look.board} rect={layout.board} route={look.ui.outsOnBoard && state.phase === "aim" ? up?.out : null} accent={look.ui.accent} />
            <HudView look={look} view={view} layout={layout} actions={hudActions} seed={look.seed} />
          </>
        )}
      </div>

      <div className="lab-ui lab-panel">
        <LevaPanel store={store} fill={false} titleBar={{ title: "Darts", filter: false }} theme={{ sizes: { rootWidth: "330px", controlWidth: "150px" } }} />
      </div>

      <aside className="lab-ui lab-rail" aria-label="Saved looks">
        <p className="lab-rail__title">Saved</p>
        {saved.length === 0 ? (
          <p className="lab-rail__empty">Press S to keep one</p>
        ) : (
          saved.map((item) => (
            <button key={item.id} type="button" className="lab-rail__item" data-live={keyOf(item.look) === liveKey || undefined} onClick={() => actions.current.apply(item)}>
              <span className="lab-rail__swatch" style={{ background: item.look.ui.accent }} />
              <span className="lab-rail__mode">{item.look.board.palette}</span>
              <span className="lab-rail__seed">#{item.look.seed}</span>
              <time className="lab-rail__time">{time(item.savedAt)}</time>
            </button>
          ))
        )}
      </aside>

      <div className="lab-ui lab-hud">
        <p className="lab-hud__seed">
          <b>{look.board.palette}</b> · seed {seed} · {view.variant ?? values.variant} · {values.screen}
          {lookKey === liveKey ? " · live" : ""}
        </p>
        <p className="lab-hud__help">Click the stage for a new variation · N new · S save to {lookPath}</p>
      </div>

      {toast && (
        <p className="lab-ui lab-toast" role="status">
          {toast}
        </p>
      )}
    </div>
  );
}
