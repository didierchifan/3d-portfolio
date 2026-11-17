"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";

import { BOARD } from "./board";
import { drawBoard, numberFont } from "./drawBoard";

const SIZE = 2048; // texture pixels: crisp up to a ~1300 device-pixel board

// The regulation vector board, laid over the model's baked one while you play.
export default function VectorBoard({ board, shown }) {
  const gl = useThree((state) => state.gl);
  const material = useRef();
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, []);

  useEffect(() => {
    texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const paint = () => {
      drawBoard(texture.image.getContext("2d"), SIZE, board);
      texture.needsUpdate = true;
    };
    paint();
    // the number face may still be on its way: paint again once it's in
    let current = true;
    document.fonts
      ?.load(`${board.numbers.weight} 40px ${numberFont(board)}`)
      .then(() => current && paint())
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [board, texture, gl]);

  useEffect(() => () => texture.dispose(), [texture]);

  // swaps in over the baked board as the camera arrives, and back out on leaving
  useFrame((_, delta) => {
    const m = material.current;
    if (!m) return;
    m.opacity = THREE.MathUtils.damp(m.opacity, shown ? 1 : 0, 7, delta);
    m.visible = m.opacity > 0.002;
  });

  return (
    <mesh position-z={0.0008} renderOrder={1}>
      <circleGeometry args={[BOARD.radius, 160]} />
      <meshBasicMaterial ref={material} map={texture} transparent opacity={0} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}
