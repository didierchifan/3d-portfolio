"use client";

/**
 * The records the changer (input/record-changer.ts) has in the air: out of a sleeve, across to a deck,
 * held over the platter while their sound decodes, laid down; or from the platter back into their sleeve.
 * Each travels on a curve that leaves along its starting direction (up out of a sleeve, up off a platter)
 * and arrives along its ending one, turning from upright to flat on the way. Built like the turntable's
 * record (same vinyl, grooves and label), centred, so it hands over without a jump.
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useReducer, useRef } from "react";
import * as THREE from "three";
import { DISC, grooveMap } from "@/app/dj-ing/engine/groove";
import type { PeaksData } from "@/app/dj-ing/engine/peaks";
import type { VinylRecord } from "@/app/dj-ing/engine/types";
import type { Anchor, RecordChanger } from "@/app/dj-ing/input/record-changer";
import type { BoothFrame } from "./frame";
import { vinylMaterial } from "./materials";
import { MK7 } from "./mk7";
import { grooveTexture, labelTexture } from "./textures";
import { sharedGrooveDirection } from "./Turntable";

/** Where an anchor is in the booth: the disc's centre, its orientation, and the way out of it. */
export type Placement = { position: THREE.Vector3; quaternion: THREE.Quaternion; away: THREE.Vector3 };
export type Resolve = (anchor: Anchor, out: Placement) => void;

type Props = {
  changer: RecordChanger<{ peaks?: unknown }> | null;
  frame: React.MutableRefObject<BoothFrame>;
  resolve: Resolve;
};

const placement = (): Placement => ({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), away: new THREE.Vector3() });
const ease = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * u);
const smooth = (a: number, b: number, u: number) => {
  const x = Math.min(1, Math.max(0, (u - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const T = MK7.record.thickness;

function FlyingDisc({ id, record, peaks, changer, frame, resolve }: {
  id: string;
  record: VinylRecord;
  peaks: PeaksData | null;
  changer: RecordChanger<{ peaks?: unknown }>;
  frame: React.MutableRefObject<BoothFrame>;
  resolve: Resolve;
}) {
  const group = useRef<THREE.Group>(null);
  const vinyl = useMemo(() => vinylMaterial(sharedGrooveDirection()), []);
  const label = useMemo(() => new THREE.MeshStandardMaterial({ map: labelTexture(record), roughness: 0.55 }), [record]);
  const edge = useMemo(() => new THREE.MeshStandardMaterial({ color: "#0a0a0b", roughness: 0.25 }), []);
  const groove = useMemo(
    () => grooveTexture(peaks ? grooveMap(peaks.frames, peaks.sampleRate, record.rpm) : null, peaks),
    [peaks, record]
  );
  useEffect(() => {
    vinyl.uniforms.uGroove.value = groove;
    return () => groove.dispose();
  }, [vinyl, groove]);
  useEffect(
    () => () => {
      vinyl.material.dispose();
      label.map?.dispose();
      label.dispose();
      edge.dispose();
    },
    [vinyl, label, edge]
  );

  const scratch = useMemo(() => ({ a: placement(), b: placement(), p1: new THREE.Vector3(), p2: new THREE.Vector3() }), []);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const disc = changer.discs().find((d) => d.record.id === id);
    if (!disc) {
      g.visible = false;
      return;
    }
    g.visible = true;
    const { a, b, p1, p2 } = scratch;
    resolve(disc.to, b);
    const u = disc.duration > 0 ? Math.min(1, Math.max(0, (frame.current.wall - disc.start) / disc.duration)) : 1;
    if (u >= 1) {
      g.position.copy(b.position);
      g.quaternion.copy(b.quaternion);
      return;
    }
    resolve(disc.from, a);
    if (u <= 0) {
      g.position.copy(a.position);
      g.quaternion.copy(a.quaternion);
      return;
    }
    // a cubic curve: out along the start's way out, in along the end's
    const reach = Math.min(0.34, a.position.distanceTo(b.position) * 0.6);
    p1.copy(a.position).addScaledVector(a.away, reach);
    p2.copy(b.position).addScaledVector(b.away, reach);
    const s = ease(u);
    const r = 1 - s;
    g.position
      .copy(a.position)
      .multiplyScalar(r * r * r)
      .addScaledVector(p1, 3 * r * r * s)
      .addScaledVector(p2, 3 * r * s * s)
      .addScaledVector(b.position, s * s * s);
    // clear of the sleeve before it turns, flat before it lands
    g.quaternion.slerpQuaternions(a.quaternion, b.quaternion, smooth(0.3, 0.85, s));
  });

  return (
    <group ref={group} name={`flying_${id}`} scale={0.001} visible={false}>
      <mesh rotation-x={-Math.PI / 2} position={[0, T / 2, 0]} material={vinyl.material}>
        <ringGeometry args={[DISC.label - 0.5, DISC.edge, 192, 1]} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} position={[0, -T / 2, 0]} material={edge}>
        <ringGeometry args={[DISC.label - 0.5, DISC.edge, 96, 1]} />
      </mesh>
      <mesh material={edge}>
        <cylinderGeometry args={[DISC.edge, DISC.edge, T, 96, 1, true]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, T / 2 + MK7.record.labelLift, 0]} material={label}>
        <circleGeometry args={[DISC.label, 64]} />
      </mesh>
    </group>
  );
}

export default function Flights({ changer, frame, resolve }: Props) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => changer?.subscribe(refresh), [changer]);
  if (!changer) return null;
  return (
    <>
      {changer.discs().map((d) => (
        <FlyingDisc
          key={d.record.id}
          id={d.record.id}
          record={d.record}
          peaks={(d.peaks as PeaksData | null) ?? null}
          changer={changer}
          frame={frame}
          resolve={resolve}
        />
      ))}
    </>
  );
}
