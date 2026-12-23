"use client";

import dynamic from "next/dynamic";

// WebGL, the pointer and the window's size, like the homepage it sits on: client only.
const Lab = dynamic(() => import("./Lab"), { ssr: false });

export default function LabClient(props) {
  return <Lab {...props} />;
}
