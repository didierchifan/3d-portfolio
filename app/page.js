"use client";

import dynamic from "next/dynamic";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/react";

// WebGL, the pointer and the window's size: the homepage draws on the client only.
const MacHome = dynamic(() => import("./components/mac/MacHome"), { ssr: false });

/**
 * The homepage: a Macintosh on the time axis across a dithered field (app/components/mac). Each era
 * lives at its own address (app/components/time-travel/stations.js); its disk goes into the Mac and the
 * camera dives through the screen to it. The Mac and its disks are tuned at /mac-lab; the field, axis and
 * name at /controls in development.
 */
export default function HomePage() {
  return (
    <>
      <SpeedInsights />
      <Analytics />
      <MacHome />
    </>
  );
}
