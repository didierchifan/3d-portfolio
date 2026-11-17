"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { signalTravelReady, travelSettled, whenSettled } from "./ready";

/**
 * Mount inside a <Canvas>, around the scene. Under a trip's cover, the scene mounts only once the cover
 * holds still (see whenSettled): mounting it and uploading its textures blocks the main thread, which
 * would stall the year mid-entrance. A direct visit mounts it at once. Then it signals the travel on
 * the third frame, after the first frames have compiled their shaders. It shares the scene's Suspense
 * boundary, so it only counts frames once everything that suspends has loaded.
 */
export default function TravelReady({ children }) {
  const [open, setOpen] = useState(travelSettled);
  useEffect(() => (open ? undefined : whenSettled(() => setOpen(true))), [open]);
  if (!open) return null;
  return (
    <>
      {children}
      <Signal />
    </>
  );
}

function Signal() {
  const frames = useRef(0);
  useFrame(() => {
    if (frames.current > 3) return;
    frames.current += 1;
    if (frames.current === 3) signalTravelReady();
  });
  return null;
}
