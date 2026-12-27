"use client";

/**
 * The headphones, lying on the table behind the mixer. Press them to go round their three states: off (the
 * room only), on one ear (cue in the left ear, room in the right), on (cue, the room muffled underneath).
 * A cup's ring lights for each ear that hears the cue. Millimetres; the node is `headphones`.
 */

import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Headphones as State } from "@/app/dj-ing/engine/mixer-controls";

type Props = {
  state: State;
  onCycle: () => void;
  /** Metres, on the table. */
  position: [number, number, number];
  rotation?: number;
};

const CUP = { radius: 42, depth: 26, spread: 82 };
const approach = (value: number, target: number, rate: number, dt: number) => value + (target - value) * (1 - Math.exp(-dt * rate));

export default function Headphones({ state, onCycle, position, rotation = 0 }: Props) {
  const gl = useThree((s) => s.gl);
  const mats = useMemo(
    () => ({
      shell: new THREE.MeshStandardMaterial({ color: "#161617", roughness: 0.4, metalness: 0.3 }),
      cushion: new THREE.MeshStandardMaterial({ color: "#0b0b0b", roughness: 0.85 }),
      band: new THREE.MeshStandardMaterial({ color: "#1c1c1d", roughness: 0.5, metalness: 0.5 }),
      metal: new THREE.MeshStandardMaterial({ color: "#9a9a98", roughness: 0.3, metalness: 1 }),
      left: new THREE.MeshStandardMaterial({ color: "#2a1a10", emissive: "#f97316", emissiveIntensity: 0, roughness: 0.4 }),
      right: new THREE.MeshStandardMaterial({ color: "#2a1a10", emissive: "#f97316", emissiveIntensity: 0, roughness: 0.4 }),
    }),
    []
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  const glow = useRef({ left: 0, right: 0 });
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const g = glow.current;
    g.left = approach(g.left, state === "off" ? 0 : 1.6, 10, dt);
    g.right = approach(g.right, state === "on" ? 1.6 : 0, 10, dt);
    mats.left.emissiveIntensity = g.left;
    mats.right.emissiveIntensity = g.right;
  });

  const press = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onCycle();
  };

  // lying cups down, the band arcing behind them
  return (
    <group name="headphones" position={position} rotation-y={rotation} scale={0.001}>
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * CUP.spread, 0, 0]}>
          <mesh position={[0, 6, 0]} material={mats.cushion} castShadow>
            <cylinderGeometry args={[CUP.radius, CUP.radius - 2, 12, 40]} />
          </mesh>
          <mesh position={[0, 12 + (CUP.depth - 12) / 2, 0]} material={mats.shell} castShadow>
            <cylinderGeometry args={[CUP.radius - 4, CUP.radius, CUP.depth - 12, 40]} />
          </mesh>
          {/* the ring that lights: left = the cue ear */}
          <mesh position={[0, CUP.depth + 0.05, 0]} rotation-x={-Math.PI / 2} material={side < 0 ? mats.left : mats.right}>
            <ringGeometry args={[CUP.radius - 12, CUP.radius - 8, 40]} />
          </mesh>
          <mesh position={[0, CUP.depth + 2, -CUP.radius + 6]} material={mats.metal} castShadow>
            <boxGeometry args={[10, 4, 14]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, CUP.depth + 4, -CUP.radius + 6]} rotation-x={-Math.PI / 2} material={mats.band} castShadow>
        <torusGeometry args={[CUP.spread, 6, 14, 64, Math.PI]} />
      </mesh>
      <mesh
        position={[0, 18, -40]}
        onPointerDown={press}
        onPointerOver={() => {
          gl.domElement.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          gl.domElement.style.cursor = "";
        }}
      >
        <boxGeometry args={[CUP.spread * 2 + CUP.radius * 2 + 10, 50, CUP.radius * 2 + CUP.spread + 20]} />
        <meshBasicMaterial visible={false} />
      </mesh>
    </group>
  );
}
