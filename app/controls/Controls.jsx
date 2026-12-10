"use client";

import dynamic from "next/dynamic";

// Client-only, like "/". The panel is its own chunk: "/" never loads leva.
const Home = dynamic(() => import("../components/home/Home"), { ssr: false });
const Tweaks = dynamic(() => import("../components/home/Tweaks"), { ssr: false });

export default function Controls() {
  return <Home Tweaks={Tweaks} />;
}
