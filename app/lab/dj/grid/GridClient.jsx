"use client";

import dynamic from "next/dynamic";

const Grid = dynamic(() => import("./Grid"), { ssr: false });

export default function GridClient(props) {
  return <Grid {...props} />;
}
