"use client";
// The Macintosh lab: the homepage itself (MacHome) with a panel over it. Every knob of the Mac and its
// disks is live; S saves the look. In development Save writes look.json, which the homepage imports
// (saving is shipping); on the live site it copies the look and keeps it in this browser's rail.

import { button, folder, LevaPanel, useControls, useCreateStore } from "leva";
import { useEffect, useMemo, useRef, useState } from "react";

import MacHome from "@/app/components/mac/MacHome";
import { FLAT, GROUPS, freshSeed, normalizeLook, randomLook, toLook, toValues } from "@/app/components/mac/look";
import "./lab.css";

const TITLES = { stage: "Stage", body: "Body", screen: "Screen", image: "Image", disk: "Disks", invite: "Invitation", dive: "Dive", words: "Words", busy: "Not live yet" };
/** Saved looks on the live site, where the lab can't write files: this browser's. */
const LOCAL = "mac-lab-saved";
const keyOf = (look) => JSON.stringify(normalizeLook(look));
const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const readLocal = () => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL) ?? "[]");
  } catch {
    return [];
  }
};

// The panel: Preview first (lab only, never saved), then one folder per part of the look. Every row is
// always there (leva's layout breaks when rows come and go).
function schema(look, actions) {
  const folders = {
    Preview: folder({
      "dive in (enter)": button(() => actions.current.dive()),
      "back out (esc)": button(() => actions.current.back()),
      "home: out of the screen": button(() => actions.current.home()),
      "new look (n)": button(() => actions.current.vary()),
      "previous look (⌫)": button(() => actions.current.undo()),
      "save (s)": button(() => actions.current.save()),
      "lock again (the phone's lock screen)": button(() => actions.current.relock()),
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

export default function Lab({ initialLook, initialSaved, canSave }) {
  const start = useMemo(() => normalizeLook(initialLook), [initialLook]);
  const store = useCreateStore();
  const actions = useRef({});
  const [values, set] = useControls(() => schema(start, actions), { store });
  const [seed, setSeed] = useState(start.seed);
  const look = useMemo(() => toLook(values, seed), [values, seed]);
  const lookRef = useRef(look);
  lookRef.current = look;
  const api = useRef(null);

  const [saved, setSaved] = useState(() => (canSave ? initialSaved : readLocal()));
  const [liveKey, setLiveKey] = useState(() => keyOf(start));
  const [toast, setToast] = useState(null);
  const history = useRef([]);

  actions.current = {
    dive: () => api.current?.dive(),
    back: () => api.current?.back(),
    home: () => api.current?.home(),
    relock: () => api.current?.relock(),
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
      if (!canSave) {
        // the live site can't write look.json: this browser keeps it
        const list = [{ id: Date.now(), savedAt: new Date().toISOString(), look: current }, ...readLocal()].slice(0, 40);
        try {
          localStorage.setItem(LOCAL, JSON.stringify(list));
        } catch {}
        setSaved(list);
        setLiveKey(keyOf(current));
        return setToast("Copied to clipboard · kept in this browser (look.json is written in development)");
      }
      try {
        const res = await fetch("/mac-lab/save", {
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

  // keys: N new look, ⌫ the previous one, S save (Esc, ← → Enter Space are the homepage's)
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
      const key = e.key.toLowerCase();
      if (key === "n") actions.current.vary();
      else if (key === "backspace") actions.current.undo();
      else if (key === "s") actions.current.save();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // a handle for scripted captures
  useEffect(() => {
    window.macLab = {
      set: (partial) => set(partial),
      seed: (s) => setSeed(s),
      dive: () => actions.current.dive(),
      back: () => actions.current.back(),
      home: () => actions.current.home(),
      relock: () => actions.current.relock(),
      state: () => api.current?.state(),
    };
    return () => delete window.macLab;
  }, [set]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(id);
  }, [toast]);

  return (
    <MacHome
      look={look}
      preview={{ scrub: values.scrubOn ? values.scrub : null, cruise: values.cruise, goToPage: values.goToPage }}
      apiRef={api}
      className="lab-mac"
    >
      <div className="lab-ui lab-panel" data-ui>
        <LevaPanel store={store} fill={false} titleBar={{ title: "Macintosh", filter: false }} theme={{ sizes: { rootWidth: "320px", controlWidth: "150px" } }} />
      </div>

      <aside className="lab-ui lab-rail" aria-label="Saved looks" data-ui>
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

      {toast && (
        <p className="lab-ui lab-toast" role="status" data-ui>
          {toast}
        </p>
      )}
    </MacHome>
  );
}
