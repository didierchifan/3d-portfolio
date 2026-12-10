"use client";

import dynamic from "next/dynamic";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/react";

// WebGL, the pointer and the window's size: the homepage draws on the client only.
const Home = dynamic(() => import("./components/home/Home"), { ssr: false });

/**
 * The homepage: the time axis across a dithered field (app/components/home). Each era lives at its
 * own address (app/components/time-travel/stations.js); the room is /a-web-gl-story. To tune this
 * page, open /controls in development.
 */
export default function HomePage() {
  return (
    <>
      <SpeedInsights />
      <Analytics />
      <Home />
    </>
  );
}
