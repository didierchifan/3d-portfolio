"use client";

/**
 * The record crate beside deck B (crate-layout.ts): birch ply, the records standing in white die-cut
 * sleeves with their labels showing through the holes. Point at a sleeve and it rises a little, its title
 * in the readout. Click one and the crate opens at it: the records in front flip forward, its face shows.
 * Click the open one and it comes up out of the crate, held up while a deck is chosen. The wheel flips
 * through. A sleeve whose record is on a deck shows an empty hole.
 *
 * The sleeves are one instanced mesh; each label is its own small mesh (they differ in texture). Poses
 * glide in the frame loop; React only re-renders when a choice changes. Named nodes: crate, sleeves,
 * label_<id>.
 */

import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DISC } from "@/app/dj-ing/engine/groove";
import type { VinylRecord } from "@/app/dj-ing/engine/types";
import { CRATE, CRATE_AT, HOVER_LIFT, PRESENTED, SLEEVE, type SleevePose, lifted, slotPose } from "./crate-layout";
import { sleeveBpm } from "../ui/modes";
import { birchTexture, labelTexture, plyEdgeTexture } from "./textures";

type Props = {
  records: VinylRecord[];
  /** Records whose disc is in its sleeve. */
  home: ReadonlySet<string>;
  /** The deck a record is on, if any (for the readout). */
  deckOf: (id: string) => 0 | 1 | null;
  /** The record the crate is open at (null: the front one), and the one held up over the crate. */
  peek: string | null;
  presented: string | null;
  onPick: (id: string) => void;
  onBrowse: (step: 1 | -1) => void;
  /** Whether the readout gives the record's BPM, as a sleeve sticker would (never in Professional). */
  sleeveBpm?: boolean;
  onReadout?: (text: string | null) => void;
  /** Where every sleeve is right now (crate space), for the records in the air to leave from and return to. */
  live?: React.MutableRefObject<SleevePose[]>;
};

/** Where a sleeve's label sits: inside it, just behind the front, facing out through the hole. */
const LABEL_Z = 0.4;
/** Where a cover (the record's own sleeve art) sits: just in front of the sleeve's face. */
const COVER_Z = SLEEVE.thickness / 2 + 0.25;

/** The sleeve's parts as material groups: front, back, three edges, the inside seen through the hole. */
const SLEEVE_PARTS = 6;

/** A die-cut sleeve, open at the top, in its own frame (front towards +z, centre at the origin). */
function sleeveGeometry(): THREE.BufferGeometry {
  const h = SLEEVE.size / 2;
  const t = SLEEVE.thickness;
  const shape = new THREE.Shape();
  shape.moveTo(-h, -h);
  shape.lineTo(h, -h);
  shape.lineTo(h, h);
  shape.lineTo(-h, h);
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, SLEEVE.hole, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const front = new THREE.ShapeGeometry(shape, 48);
  front.translate(0, 0, t / 2);
  const back = new THREE.PlaneGeometry(SLEEVE.size, SLEEVE.size);
  back.rotateY(Math.PI);
  back.translate(0, 0, -t / 2);
  const left = new THREE.BoxGeometry(0.4, SLEEVE.size, t);
  left.translate(-h + 0.2, 0, 0);
  const right = left.clone();
  right.translate(2 * h - 0.4, 0, 0);
  const bottom = new THREE.BoxGeometry(SLEEVE.size, 0.4, t);
  bottom.translate(0, -h + 0.2, 0);
  // the inside of the back, in shadow: what an empty sleeve shows through its hole
  const inside = new THREE.CircleGeometry(SLEEVE.hole + 6, 48);
  inside.translate(0, 0, -t / 2 + 0.05);
  const parts = [front, back, left, right, bottom, inside].map((g) => {
    const out = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(out.attributes)) if (!["position", "normal", "uv"].includes(name)) out.deleteAttribute(name);
    return out;
  });
  // one group per part: the paper, and the dark inside (SLEEVE_PARTS)
  const merged = mergeGeometries(parts, true);
  if (!merged) throw new Error("sleeve geometry");
  return merged;
}

/** A side wall: tall at the back, low at the front, a hand-hold through it. Built in (−z, y), extruded along x. */
function sideGeometry(): THREE.ExtrudeGeometry {
  const { depth: D, back: HB, front: HF, handle } = CRATE;
  const shape = new THREE.Shape();
  shape.moveTo(D / 2, 0);
  shape.lineTo(-D / 2, 0);
  shape.lineTo(-D / 2, HF);
  shape.lineTo(D / 2, HB);
  shape.closePath();
  const top = (HB + HF) / 2 - handle.fromTop;
  const r = handle.height / 2;
  const hole = new THREE.Path();
  hole.moveTo(-handle.width / 2 + r, top);
  hole.absarc(-handle.width / 2 + r, top - r, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  hole.lineTo(handle.width / 2 - r, top - handle.height);
  hole.absarc(handle.width / 2 - r, top - r, r, -Math.PI / 2, Math.PI / 2, false);
  hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: CRATE.wall, bevelEnabled: false, curveSegments: 16 });
  // shape x is −z, the extrusion runs along +x
  g.rotateY(Math.PI / 2);
  return g;
}

const poseMatrix = (pose: SleevePose, m: THREE.Matrix4, q: THREE.Quaternion, e: THREE.Euler, p: THREE.Vector3) => {
  e.set(pose.tilt, pose.yaw, 0, "YXZ");
  q.setFromEuler(e);
  p.set(pose.x, pose.y, pose.z);
  return m.compose(p, q, ONE);
};
const ONE = new THREE.Vector3(1, 1, 1);

const describe = (record: VinylRecord, deck: 0 | 1 | null, bpm: boolean) =>
  `${record.title} · ${record.artist} · ${record.rpm === 33 ? "33⅓" : "45"}${bpm ? ` · ${sleeveBpm(record.bpm)}` : ""}${
    deck === null ? "" : ` · on deck ${deck === 0 ? "A" : "B"}`
  }`;

export default function Crate({ records, home, deckOf, peek, presented, onPick, onBrowse, sleeveBpm: showBpm = false, onReadout, live }: Props) {
  const gl = useThree((s) => s.gl);
  const count = records.length;

  const mats = useMemo(() => {
    const birch = birchTexture();
    const edge = plyEdgeTexture();
    // the extruded sides' UVs are in millimetres
    const birchMm = birch.clone();
    birchMm.repeat.set(1 / 420, 1 / 300);
    const edgeMm = edge.clone();
    edgeMm.repeat.set(1 / 60, 1 / CRATE.wall);
    return {
      face: new THREE.MeshStandardMaterial({ map: birch, roughness: 0.72 }),
      edge: new THREE.MeshStandardMaterial({ map: edge, roughness: 0.8 }),
      faceMm: new THREE.MeshStandardMaterial({ map: birchMm, roughness: 0.72 }),
      edgeMm: new THREE.MeshStandardMaterial({ map: edgeMm, roughness: 0.8 }),
      // white die-cut paper: the label shows through the hole, an empty sleeve shows its own inside
      sleeve: new THREE.MeshStandardMaterial({ color: "#e6e2d8", roughness: 0.9 }),
      inside: new THREE.MeshStandardMaterial({ color: "#3b3936", roughness: 0.95 }),
      textures: [birch, edge, birchMm, edgeMm],
    };
  }, []);
  const geo = useMemo(
    () => ({
      sleeve: sleeveGeometry(),
      side: sideGeometry(),
      label: new THREE.CircleGeometry(DISC.label, 48),
      cover: new THREE.PlaneGeometry(SLEEVE.size, SLEEVE.size),
    }),
    []
  );
  const labels = useMemo(
    () => records.map((r) => new THREE.MeshStandardMaterial({ map: labelTexture(r, 256), roughness: 0.6 })),
    [records]
  );
  const covers = useMemo(() => {
    const loader = new THREE.TextureLoader();
    return records.map((r) => {
      if (!r.sleeveSrc) return null;
      const material = new THREE.MeshStandardMaterial({ roughness: 0.7 });
      loader.load(r.sleeveSrc, (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        material.map = texture;
        material.needsUpdate = true;
      });
      return material;
    });
  }, [records]);
  useEffect(
    () => () => {
      for (const m of [mats.face, mats.edge, mats.faceMm, mats.edgeMm, mats.sleeve, mats.inside]) m.dispose();
      for (const t of mats.textures) t.dispose();
      for (const g of Object.values(geo)) g.dispose();
    },
    [mats, geo]
  );
  useEffect(
    () => () => {
      for (const m of labels) {
        m.map?.dispose();
        m.dispose();
      }
      for (const m of covers) {
        m?.map?.dispose();
        m?.dispose();
      }
    },
    [labels, covers]
  );

  const sleeves = useMemo(() => {
    const parts = Array.from({ length: SLEEVE_PARTS }, (_, i) => (i === SLEEVE_PARTS - 1 ? mats.inside : mats.sleeve));
    const mesh = new THREE.InstancedMesh(geo.sleeve, parts, Math.max(1, count));
    mesh.name = "sleeves";
    mesh.count = count;
    mesh.frustumCulled = false;
    // every pose a sleeve can take, the held-up one included
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 300, 0), 650);
    return mesh;
  }, [geo, mats, count]);
  useEffect(() => () => sleeves.dispose(), [sleeves]);

  // poses glide towards where each sleeve should be
  const own = useRef<SleevePose[]>([]);
  const poses = live ?? own;
  const hover = useRef<number | null>(null);
  const labelRefs = useRef<(THREE.Mesh | null)[]>([]);
  const coverRefs = useRef<(THREE.Mesh | null)[]>([]);
  const scratch = useMemo(
    () => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), offset: new THREE.Matrix4() }),
    []
  );
  const open = Math.max(0, peek ? records.findIndex((r) => r.id === peek) : 0);
  const choice = useRef({ open, presented });
  choice.current = { open, presented };

  useFrame((_, delta) => {
    const k = 1 - Math.exp(-Math.min(delta, 0.1) * 9);
    const list = poses.current;
    const { m, q, e, p, offset } = scratch;
    for (let i = 0; i < count; i++) {
      const id = records[i].id;
      const slot = slotPose(i, count, choice.current.open);
      const goal = choice.current.presented === id ? PRESENTED : hover.current === i ? lifted(slot, HOVER_LIFT) : slot;
      const pose = (list[i] ??= { ...slotPose(i, count) });
      pose.x += (goal.x - pose.x) * k;
      pose.y += (goal.y - pose.y) * k;
      pose.z += (goal.z - pose.z) * k;
      pose.tilt += (goal.tilt - pose.tilt) * k;
      pose.yaw += (goal.yaw - pose.yaw) * k;
      poseMatrix(pose, m, q, e, p);
      sleeves.setMatrixAt(i, m);
      const label = labelRefs.current[i];
      if (label) {
        label.matrix.multiplyMatrices(m, offset.makeTranslation(0, 0, LABEL_Z));
        label.matrixWorldNeedsUpdate = true;
      }
      const cover = coverRefs.current[i];
      if (cover) {
        cover.matrix.multiplyMatrices(m, offset.makeTranslation(0, 0, COVER_Z));
        cover.matrixWorldNeedsUpdate = true;
      }
    }
    sleeves.instanceMatrix.needsUpdate = true;
  });

  const cursor = (value: string) => {
    gl.domElement.style.cursor = value;
  };
  const handlers = {
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      const i = e.instanceId;
      if (i === undefined || i === hover.current) return;
      e.stopPropagation();
      hover.current = i;
      cursor("pointer");
      onReadout?.(describe(records[i], deckOf(records[i].id), showBpm));
    },
    onPointerOut: () => {
      hover.current = null;
      cursor("");
      onReadout?.(null);
    },
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      const i = e.instanceId;
      if (i === undefined) return;
      e.stopPropagation();
      onPick(records[i].id);
      onReadout?.(describe(records[i], deckOf(records[i].id), showBpm));
    },
  };
  // the wheel flips through the records anywhere over the crate, sleeves or walls
  const onWheel = (e: ThreeEvent<WheelEvent>) => {
    e.stopPropagation();
    if (e.deltaY !== 0) onBrowse(e.deltaY > 0 ? 1 : -1);
  };

  const { width: W, depth: D, back: HB, front: HF, wall: T, floor: F } = CRATE;
  // box faces: +x, −x, +y, −y, +z, −z
  const wall = [mats.edge, mats.edge, mats.edge, mats.edge, mats.face, mats.face];
  const floor = [mats.edge, mats.edge, mats.face, mats.face, mats.edge, mats.edge];
  const side = [mats.faceMm, mats.edgeMm];

  return (
    <group name="crate" position={[CRATE_AT.x / 1000, 0, CRATE_AT.z / 1000]} rotation-y={CRATE_AT.yaw} scale={0.001} onWheel={onWheel}>
      <mesh position={[0, F / 2, 0]} material={floor}>
        <boxGeometry args={[W, F, D]} />
      </mesh>
      <mesh position={[0, HB / 2, -D / 2 + T / 2]} material={wall}>
        <boxGeometry args={[W - 2 * T, HB, T]} />
      </mesh>
      <mesh position={[0, HF / 2, D / 2 - T / 2]} material={wall}>
        <boxGeometry args={[W - 2 * T, HF, T]} />
      </mesh>
      <mesh geometry={geo.side} material={side} position={[-W / 2, 0, 0]} />
      <mesh geometry={geo.side} material={side} position={[W / 2 - T, 0, 0]} />

      <primitive object={sleeves} {...handlers} />
      {records.map((r, i) => (
        <mesh
          key={r.id}
          name={`label_${r.id}`}
          ref={(el) => {
            labelRefs.current[i] = el;
            if (el) el.matrixAutoUpdate = false;
          }}
          geometry={geo.label}
          material={labels[i]}
          visible={home.has(r.id)}
        />
      ))}
      {records.map((r, i) =>
        covers[i] ? (
          <mesh
            key={`cover_${r.id}`}
            ref={(el) => {
              coverRefs.current[i] = el;
              if (el) el.matrixAutoUpdate = false;
            }}
            geometry={geo.cover}
            material={covers[i]!}
          />
        ) : null
      )}
    </group>
  );
}
