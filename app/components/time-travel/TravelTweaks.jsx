"use client";

import { button, folder, LevaPanel, useControls, useCreateStore } from "leva";
import { useEffect, useMemo, useRef, useState } from "react";
import saved from "./travel.config.json";
import { normalizeConfig, sampleConfig } from "./config";
import { SLOWMO, freshSeed, knobFolders, pickKnobs } from "./knobs";

/** The dev-only endpoint that writes travel.config.json (app/lab/time-travel/save/route.js). */
const SAVE_URL = "/lab/time-travel/save";

/**
 * Every knob of the transition, on the real pages, in development. A change applies to the next trip;
 * "new variation" draws a whole seeded config and travels at once; "save" writes travel.config.json,
 * which is what production ships. Its own leva store, so it never mixes with other panels. Shown at
 * /controls only (the room, with this panel on top); other pages never draw it.
 */
export default function TravelTweaks({ initial, slowmo, onChange, onSlowmo, onTravel }) {
  const store = useCreateStore();
  const actions = useRef({});
  const [values, set] = useControls(
    () => ({
      "Time travel": folder({
        "travel to the other era": button(() => actions.current.travel()),
        "new variation": button(() => actions.current.vary()),
        // No dots in leva keys: a dot nests the row into folders.
        "save to config file": button(() => actions.current.save()),
        "revert to saved": button(() => actions.current.revert()),
        slowmo: { ...SLOWMO, value: slowmo },
      }),
      ...knobFolders(initial),
    }),
    { store },
  );
  const [seed, setSeed] = useState(initial.seed);
  const [toast, setToast] = useState(null);
  const travelAfterChange = useRef(false);
  const config = useMemo(() => normalizeConfig({ ...pickKnobs(values), seed }), [values, seed]);

  // Hand every change to the next trip; a new variation also takes that trip.
  useEffect(() => {
    onChange(config);
    if (!travelAfterChange.current) return;
    travelAfterChange.current = false;
    onTravel();
  }, [config, onChange, onTravel]);

  useEffect(() => {
    onSlowmo(values.slowmo);
  }, [values.slowmo, onSlowmo]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(id);
  }, [toast]);

  actions.current = {
    travel: () => onTravel(),
    vary: () => {
      const next = freshSeed();
      travelAfterChange.current = true;
      setSeed(next);
      set(pickKnobs(sampleConfig(next)));
    },
    revert: () => {
      const next = normalizeConfig(saved);
      setSeed(next.seed);
      set(pickKnobs(next));
    },
    save: async () => {
      navigator.clipboard?.writeText(JSON.stringify(config, null, 2)).catch(() => {});
      try {
        const res = await fetch(SAVE_URL, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ config }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setToast(`Saved → ${data.path} · copied to clipboard`);
      } catch (error) {
        setToast(`Copied to clipboard, but saving failed: ${error.message}`);
      }
    },
  };

  return (
    <>
      {/* Pinned top-right: no drag handle, so it can't be moved by accident. */}
      <LevaPanel
        store={store}
        titleBar={{ title: `Time travel · ${config.mode} #${config.seed}`, filter: false, drag: false }}
        theme={{ sizes: { rootWidth: "340px", controlWidth: "150px" } }}
      />
      {toast && (
        <p
          role="status"
          style={{
            position: "fixed",
            top: 14,
            left: "50%",
            zIndex: 1001,
            margin: 0,
            padding: "8px 12px",
            borderRadius: 6,
            background: "#181818",
            color: "#ebe9e4",
            font: "500 12px/1.4 ui-sans-serif, system-ui, sans-serif",
            transform: "translateX(-50%)",
            boxShadow: "0 6px 20px -8px rgb(0 0 0 / 0.5)",
          }}
        >
          {toast}
        </p>
      )}
    </>
  );
}
