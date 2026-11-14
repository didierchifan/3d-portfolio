"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { signalTravelReady } from "./ready";

/**
 * Mount inside a <Canvas>, beside the scene. It mounts only once everything that suspends has loaded,
 * and signals on the third frame, after the first frames have compiled their shaders.
 */
export default function TravelReady() {
  const frames = useRef(0);
  useFrame(() => {
    if (frames.current > 3) return;
    frames.current += 1;
    if (frames.current === 3) signalTravelReady();
  });
  return null;
}
