"use client";

import dynamic from "next/dynamic";

// WebGL, Web Audio and window from the first render: never on the server, and only fetched on this page.
const BoothLab = dynamic(() => import("./BoothLab"), { ssr: false });

export default function BoothClient(props) {
  return <BoothLab {...props} />;
}
