"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

import { useDarts } from "./store";

// The HUD brings framer-motion, which nothing else on the home page uses, so it
// loads the first time someone steps up to the board: the camera's flight there
// covers the wait. Once loaded it stays mounted, so it can animate itself out.
const DartsHud = dynamic(() => import("./DartsHud"), { ssr: false });

export default function LazyDartsHud() {
  const [wanted, setWanted] = useState(() => useDarts.getState().active);

  useEffect(() => {
    if (wanted) return;
    return useDarts.subscribe((state) => {
      if (state.active) setWanted(true);
    });
  }, [wanted]);

  return wanted ? <DartsHud /> : null;
}
