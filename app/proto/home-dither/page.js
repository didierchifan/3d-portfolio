"use client";
// PROTOTYPE — throwaway route. Delete this folder once a direction is picked.
import dynamic from "next/dynamic";

// WebGL, leva and the URL state are all client-only.
const Harness = dynamic(() => import("./Harness"), { ssr: false });

export default function Page() {
  return <Harness />;
}
