"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

import { timeAxisHeight } from "./camera";
import { dartsLayout } from "./layout";
import { LOOK } from "./look";
import { useDarts } from "./store";
import HudView from "./hud/HudView";
import { viewModel } from "./hud/model";
import "./darts.css";
import "./hud/hud.css";

// the room listens for this and stands you back up
const leave = () => document.dispatchEvent(new Event("leaveDarts"));

// The darts HUD over the canvas: the store, seen through the shipped look.
export default function DartsHud() {
  const active = useDarts((state) => state.active);
  return (
    <AnimatePresence>
      {active && (
        <motion.div key="darts-hud" className="absolute inset-0 z-20" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.25 }} style={{ pointerEvents: "none" }}>
          <Hud />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// The canvas area's size, and the layout the camera framed the board for.
export function useDartsLayout(ref) {
  const [layout, setLayout] = useState(null);
  useEffect(() => {
    const element = ref.current?.parentElement;
    if (!element) return;
    const measure = () =>
      setLayout(
        dartsLayout({
          width: element.clientWidth,
          height: element.clientHeight,
          axis: timeAxisHeight(),
          phone: window.matchMedia("(max-width: 768px)").matches,
        })
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return layout;
}

function Hud() {
  const ref = useRef(null);
  const layout = useDartsLayout(ref);
  const state = useDarts();
  const view = useMemo(() => viewModel(state), [state]);
  const actions = useMemo(
    () => ({
      start: state.start,
      rematch: state.rematch,
      openSetup: state.openSetup,
      toggleMuted: state.toggleMuted,
      leave,
    }),
    [state.start, state.rematch, state.openSetup, state.toggleMuted]
  );

  // Enter plays the same game again once it's over
  useEffect(() => {
    if (view.phase !== "over") return;
    const onKeyDown = (e) => {
      if (e.key !== "Enter" || e.target.closest?.("button, a, input, textarea, select")) return;
      e.preventDefault();
      actions.rematch();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [view.phase, actions]);

  return (
    <div ref={ref} className="absolute inset-0">
      {layout && <HudView look={LOOK} view={view} layout={layout} actions={actions} seed={LOOK.seed} />}
    </div>
  );
}
