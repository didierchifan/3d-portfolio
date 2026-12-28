"use client";

import dynamic from "next/dynamic";

// The bench touches window and Web Audio from its first render; it never renders on the server.
const Bench = dynamic(() => import("./Bench"), { ssr: false });

export default function BenchClient(props) {
  return <Bench {...props} />;
}
