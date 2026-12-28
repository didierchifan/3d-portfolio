"use client";

/**
 * The booth as a scene: a table, two SL-1200MK7s either side of the mixer, the record crate beside deck B,
 * studio light, and a camera that moves between presets. One clock drives it: each frame it asks the audio
 * engine for the moment being heard, hands both decks' views to everything that draws, and lets the
 * controllers and the record changer act. The WARM4 between the decks plays the same mixer as the HTML
 * panel; the headphones lie behind it.
 */

import { Environment, Lightformer } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Engine, PreparedRecord } from "@/app/dj-ing/engine/engine";
import type { MixerConfig } from "@/app/dj-ing/engine/mixer-config";
import type { Headphones as HeadphonesState, MixerControls } from "@/app/dj-ing/engine/mixer-controls";
import type { VinylRecord } from "@/app/dj-ing/engine/types";
import type { DeckController } from "@/app/dj-ing/input/deck-controller";
import type { Anchor, RecordChanger } from "@/app/dj-ing/input/record-changer";
import Crate from "./Crate";
import { CRATE, CRATE_AT, PRESENTED, type SleevePose, sleeveCorners, slotPose } from "./crate-layout";
import Flights, { type Placement } from "./Flights";
import type { BoothFrame } from "./frame";
import Headphones from "./Headphones";
import Mixer from "./Mixer";
import { FADER_FOCUS, MK7, RECORD_TOP } from "./mk7";
import Turntable from "./Turntable";
import { WARM4 } from "./warm4";

export type CameraPreset = "booth" | "deckA" | "mixer" | "deckB" | "crate" | "faderA" | "faderB";

/** The WARM4 is 340 × 372 mm; each deck stands 20 mm clear of it, fronts in line. */
const MIXER = { width: WARM4.width / 1000, depth: WARM4.depth / 1000, height: WARM4.top / 1000 };
/** The headphones lie on the table just behind the mixer. Their band reaches 118 mm further back. */
const HEADPHONES_AT: [number, number, number] = [0.03, 0, -MIXER.depth / 2 - 0.056];
const DECK_X = MIXER.width / 2 + 0.02 + MK7.width / 2000;
const DECK_Z = MIXER.depth / 2 - MK7.depth / 2000;
export const DECKS: [number, number, number][] = [
  [-DECK_X, 0, DECK_Z],
  [DECK_X, 0, DECK_Z],
];

/** What a preset shows: a box in metres that must be in view, seen from the DJ's side at an elevation. */
type Framing = { min: [number, number, number]; max: [number, number, number]; elevation: number };

const mm = (v: number) => v / 1000;
const HALF_W = mm(MK7.width / 2);
const HALF_D = mm(MK7.depth / 2);
const deckFraming = (x: number): Framing => ({
  min: [x - HALF_W, 0, DECK_Z - HALF_D],
  max: [x + HALF_W, mm(MK7.arm.height + 12), DECK_Z + HALF_D],
  elevation: 64,
});
const faderFraming = (x: number): Framing => ({
  min: [x + mm(FADER_FOCUS.x - 52), mm(MK7.top), DECK_Z + mm(FADER_FOCUS.z - 62)],
  max: [x + mm(FADER_FOCUS.x + 46), mm(MK7.top + 10), DECK_Z + mm(FADER_FOCUS.z + 58)],
  elevation: 62,
});

/** A point in the crate's millimetres, in the booth's metres. */
const crateToWorld = (x: number, y: number, z: number): [number, number, number] => {
  const c = Math.cos(CRATE_AT.yaw);
  const sn = Math.sin(CRATE_AT.yaw);
  return [(CRATE_AT.x + x * c + z * sn) / 1000, y / 1000, (CRATE_AT.z - x * sn + z * c) / 1000];
};

/** The crate, its records flipped forward over the front, and the sleeve held up over it. */
const crateFraming = (): Framing => {
  const points: [number, number, number][] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) for (const y of [0, CRATE.back]) points.push(crateToWorld((sx * CRATE.width) / 2, y, (sz * CRATE.depth) / 2));
  for (const c of [...sleeveCorners(PRESENTED), ...sleeveCorners(slotPose(0, 2, 1))]) points.push(crateToWorld(c.x, c.y, c.z));
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of points)
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p[i]);
      max[i] = Math.max(max[i], p[i]);
    }
  return { min, max, elevation: 50 };
};

const FRAMINGS: Record<CameraPreset, Framing> = {
  booth: {
    min: [-DECK_X - HALF_W, 0, HEADPHONES_AT[2] - 0.12],
    max: [DECK_X + HALF_W, mm(MK7.arm.height + 12), MIXER.depth / 2],
    elevation: 66,
  },
  deckA: deckFraming(-DECK_X),
  mixer: {
    min: [-MIXER.width / 2, 0, -MIXER.depth / 2],
    max: [MIXER.width / 2, MIXER.height + 0.016, MIXER.depth / 2],
    elevation: 64,
  },
  deckB: deckFraming(DECK_X),
  crate: crateFraming(),
  faderA: faderFraming(-DECK_X),
  faderB: faderFraming(DECK_X),
};

/** Pixels of the canvas kept clear: the HUD on top, a margin all round. */
export type Insets = { top: number; right: number; bottom: number; left: number };

/** The least share of the canvas, each way, the framing keeps for the booth whatever the overlays cover. */
const MIN_FREE = 0.5;

/**
 * Where the camera stands so every corner of the framing's box lands inside the free part of the canvas.
 * Corners nearer the camera project larger, so the fit is done on the projected corners, not on the box's
 * width: a bisection on the distance, with the view panned at each step to centre the box in the free area.
 */
function placement(
  framing: Framing,
  camera: THREE.PerspectiveCamera,
  size: { width: number; height: number },
  insets: Insets
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const probe = camera.clone();
  probe.aspect = size.width / Math.max(1, size.height);
  probe.updateProjectionMatrix();
  const box = new THREE.Box3(new THREE.Vector3(...framing.min), new THREE.Vector3(...framing.max));
  const center = box.getCenter(new THREE.Vector3());
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
    (i) => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
  );
  const e = THREE.MathUtils.degToRad(framing.elevation);
  const dir = new THREE.Vector3(0, Math.sin(e), Math.cos(e));
  // On a short screen the overlays could leave the booth a sliver: it keeps a share of the height, and the
  // overlays sit over its edges instead.
  const share = (from: number, to: number, length: number) => {
    const need = length * MIN_FREE;
    if (length - from - to >= need) return [from, to];
    const k = Math.max(0, length - need) / Math.max(1, from + to);
    return [from * k, to * k];
  };
  const [insetTop, insetBottom] = share(insets.top, insets.bottom, size.height);
  const [insetLeft, insetRight] = share(insets.left, insets.right, size.width);
  // the free area in normalised device coordinates
  const left = -1 + (2 * insetLeft) / size.width;
  const right = 1 - (2 * insetRight) / size.width;
  const bottom = -1 + (2 * insetBottom) / size.height;
  const top = 1 - (2 * insetTop) / size.height;
  const tanV = Math.tan(THREE.MathUtils.degToRad(probe.fov) / 2);
  const pan = new THREE.Vector3();
  const p = new THREE.Vector3();
  const axisX = new THREE.Vector3();
  const axisY = new THREE.Vector3();
  const look = new THREE.Vector3();

  const aim = (d: number) => {
    probe.position.copy(center).addScaledVector(dir, d).add(pan);
    probe.lookAt(look.copy(center).add(pan));
    probe.updateMatrixWorld();
    probe.matrixWorldInverse.copy(probe.matrixWorld).invert();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of corners) {
      p.copy(c).project(probe);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    return { x0, x1, y0, y1 };
  };
  const fits = (d: number) => {
    let b = aim(d);
    for (let i = 0; i < 4; i++) {
      axisX.setFromMatrixColumn(probe.matrixWorld, 0);
      axisY.setFromMatrixColumn(probe.matrixWorld, 1);
      pan.addScaledVector(axisX, (((b.x0 + b.x1) - (left + right)) / 2) * d * tanV * probe.aspect);
      pan.addScaledVector(axisY, (((b.y0 + b.y1) - (bottom + top)) / 2) * d * tanV);
      b = aim(d);
    }
    return b.x1 - b.x0 <= right - left && b.y1 - b.y0 <= top - bottom;
  };

  let near = box.getSize(new THREE.Vector3()).length() * 0.6;
  let far = 12;
  for (let i = 0; i < 26; i++) {
    const mid = (near + far) / 2;
    if (fits(mid)) far = mid;
    else near = mid;
  }
  pan.set(0, 0, 0);
  fits(far);
  return { position: center.clone().addScaledVector(dir, far).add(pan), target: center.clone().add(pan) };
}

function CameraRig({ preset, insets }: { preset: CameraPreset; insets: Insets }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const look = useRef<THREE.Vector3 | null>(null);
  const goal = useRef<{ position: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const { top, right, bottom, left } = insets;

  useEffect(() => {
    goal.current = placement(FRAMINGS[preset], camera, size, { top, right, bottom, left });
    if (!look.current) {
      // the first framing is a cut, the rest glide
      camera.position.copy(goal.current.position);
      look.current = goal.current.target.clone();
      camera.lookAt(look.current);
    }
  }, [preset, camera, size, top, right, bottom, left]);

  useFrame((_, delta) => {
    const g = goal.current;
    if (!g || !look.current) return;
    const k = 1 - Math.exp(-Math.min(delta, 0.1) * 6);
    camera.position.lerp(g.position, k);
    look.current.lerp(g.target, k);
    camera.lookAt(look.current);
  });
  return null;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const CRATE_TURN = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, CRATE_AT.yaw);
/** A flat record stood up to face out of its sleeve. */
const STAND_UP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
/** A record's centre over the table when it lies on the platter, mm. */
const ON_PLATTER = RECORD_TOP - MK7.record.thickness / 2;
/** How high a record is held over the platter before it is laid down, mm. */
const HOVER = 45;

/**
 * Places the changer's anchors in the booth: a sleeve in the crate (where it is right now, as the crate
 * last drew it), the held-up sleeve, a platter.
 */
function makeResolve(records: VinylRecord[], live: React.MutableRefObject<SleevePose[]>) {
  const euler = new THREE.Euler();
  const turn = new THREE.Quaternion();
  const inSleeve = (pose: SleevePose, out: Placement) => {
    euler.set(pose.tilt, pose.yaw, 0, "YXZ");
    turn.copy(CRATE_TURN).multiply(new THREE.Quaternion().setFromEuler(euler));
    out.position.set(...crateToWorld(pose.x, pose.y, pose.z));
    out.quaternion.copy(turn).multiply(STAND_UP);
    out.away.copy(Y_AXIS).applyQuaternion(turn);
  };
  return (anchor: Anchor, out: Placement) => {
    if (anchor.at === "slot") {
      const index = Math.max(0, records.findIndex((r) => r.id === anchor.id));
      inSleeve(live.current[index] ?? slotPose(index, records.length), out);
    } else if (anchor.at === "presented") inSleeve(PRESENTED, out);
    else {
      const [x, , z] = DECKS[anchor.deck];
      const y = ON_PLATTER + (anchor.at === "hover" ? HOVER : 0);
      out.position.set(x + MK7.platter.x / 1000, y / 1000, z + MK7.platter.z / 1000);
      out.quaternion.setFromAxisAngle(Y_AXIS, anchor.yaw);
      out.away.copy(Y_AXIS);
    }
  };
}

/** What the crate shows and does: which records are in their sleeves, the one looked at, the one held up. */
export type CrateState = {
  home: ReadonlySet<string>;
  deckOf: (id: string) => 0 | 1 | null;
  peek: string | null;
  presented: string | null;
  onPick: (id: string) => void;
  onBrowse: (step: 1 | -1) => void;
  /** Whether a sleeve's readout gives the record's BPM (never in Professional). */
  sleeveBpm?: boolean;
};

type Props = {
  engine: Engine | null;
  controllers: [DeckController, DeckController];
  frame: React.MutableRefObject<BoothFrame>;
  preset: CameraPreset;
  /** The mixer's laws (for its readouts), and what its panel shows before the audio starts. */
  mixerConfig: MixerConfig;
  initialControls: MixerControls;
  headphones: HeadphonesState;
  onHeadphones: () => void;
  /** A mixer knob being turned: its name and reading, or null when let go. */
  onReadout?: (text: string | null) => void;
  /** Whether a knob's readout gives its reading or only its name. */
  knobValues?: boolean;
  /** Canvas pixels the overlay covers, which framings keep clear. */
  insets?: Insets;
  /** Called once per frame with the audio time being heard (the mixer's meters, the HUD). */
  onFrame?: (time: number) => void;
  /** The crate's records, front to back, and what it shows. */
  records: VinylRecord[];
  crate: CrateState;
  /** Changes records on the decks; null until the audio has started. */
  changer: RecordChanger<PreparedRecord> | null;
  /** A phone: a smaller shadow map. */
  lite?: boolean;
};

const NO_INSETS: Insets = { top: 16, right: 16, bottom: 16, left: 16 };
/** On a phone, the shadow map is redrawn every this many frames. */
const SHADOW_EVERY = 3;

export default function Booth({
  engine,
  controllers,
  frame,
  preset,
  mixerConfig,
  initialControls,
  headphones,
  onHeadphones,
  onReadout,
  knobValues = true,
  insets = NO_INSETS,
  onFrame,
  records,
  crate,
  changer,
  lite = false,
}: Props) {
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;
  const sleevePoses = useRef<SleevePose[]>([]);
  // a phone redraws the shadows every third frame: they are most of the draw calls, and what moves under
  // them (platters, records) casts the same round shadow at any angle
  const gl = useThree((s) => s.gl);
  const frames = useRef(0);
  useEffect(() => {
    if (!lite) return;
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, lite]);
  const resolve = useMemo(() => makeResolve(records, sleevePoses), [records]);

  // the clock: before anything draws
  useFrame((_, delta) => {
    if (lite && ++frames.current % SHADOW_EVERY === 0) gl.shadowMap.needsUpdate = true;
    const f = frame.current;
    const now = performance.now();
    f.wall = now / 1000;
    if (!engine) {
      f.views[0] = null;
      f.views[1] = null;
      return;
    }
    const time = engine.heardTime();
    f.dt = f.time ? Math.max(0, time - f.time) : 0;
    f.time = time;
    f.views[0] = engine.decks[0].view(time);
    f.views[1] = engine.decks[1].view(time);
    const dt = Math.min(delta, 0.1);
    controllers[0].tick(dt, now, f.views[0]);
    controllers[1].tick(dt, now, f.views[1]);
    changer?.tick(f.wall, f.views);
    onFrameRef.current?.(time);
  }, -1);

  return (
    <>
      <color attach="background" args={["#0d0d0e"]} />
      <fog attach="fog" args={["#0d0d0e", 1.9, 3.6]} />
      <ambientLight intensity={0.12} />
      <directionalLight
        position={[-0.45, 1.5, 0.85]}
        intensity={2.1}
        castShadow
        shadow-mapSize={lite ? [1024, 1024] : [2048, 2048]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.015}
      >
        <orthographicCamera attach="shadow-camera" args={[-0.9, 0.9, 0.7, -0.7, 0.1, 4]} />
      </directionalLight>
      {/* studio light for reflections, rendered once from these panels: nothing is downloaded */}
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={2.2} position={[0, 2.5, 0.6]} rotation-x={Math.PI / 2} scale={[4, 1.2, 1]} />
        <Lightformer form="rect" intensity={1.1} position={[-2.5, 1, 0.2]} rotation-y={Math.PI / 2} scale={[2.5, 0.5, 1]} />
        <Lightformer form="rect" intensity={1.1} position={[2.5, 1.2, -0.5]} rotation-y={-Math.PI / 2} scale={[2.5, 0.5, 1]} />
        <Lightformer form="rect" intensity={0.6} position={[0, 0.8, 3]} rotation-y={Math.PI} scale={[3, 0.8, 1]} />
      </Environment>

      {/* the table runs out of sight; the fog takes its far edge */}
      <mesh position={[0, -0.02, 0]} receiveShadow>
        <boxGeometry args={[4, 0.04, 2.6]} />
        <meshStandardMaterial color="#171615" roughness={0.88} />
      </mesh>

      <Turntable
        index={0}
        deck={engine?.decks[0] ?? null}
        controller={controllers[0]}
        frame={frame}
        position={DECKS[0]}
        recordHidden={() => changer?.hidesRecord(0) ?? false}
      />
      <Mixer
        mixer={engine?.mixer ?? null}
        initial={initialControls}
        config={mixerConfig}
        frame={frame}
        onReadout={onReadout}
        values={knobValues}
      />
      <Headphones state={headphones} onCycle={onHeadphones} position={HEADPHONES_AT} />
      <Turntable
        index={1}
        deck={engine?.decks[1] ?? null}
        controller={controllers[1]}
        frame={frame}
        position={DECKS[1]}
        recordHidden={() => changer?.hidesRecord(1) ?? false}
      />
      <Crate records={records} onReadout={onReadout} live={sleevePoses} {...crate} />
      <Flights changer={changer} frame={frame} resolve={resolve} />
      <CameraRig preset={preset} insets={insets} />
    </>
  );
}
