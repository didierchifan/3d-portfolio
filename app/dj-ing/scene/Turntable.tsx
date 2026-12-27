"use client";

/**
 * A Technics SL-1200MK7, built from primitives at real size (mm inside, metres outside) after the user's
 * photo, and wired to its deck. Everything that moves is derived each frame from the audio engine's view
 * of the deck (platter, record, needle) and from the controller's switches (fader, buttons, arm); nothing
 * here keeps its own clock, and nothing re-renders per frame.
 *
 * Moving parts are named nodes (platter, record, slipmat, tonearm, headshell, pitchFader, cueLever,
 * powerKnob, startStop, speed33, speed45, pitchRange, pitchReset, stylusLight) so a Blender model can take
 * their place later without touching the logic.
 */

import { RoundedBox } from "@react-three/drei";
import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useReducer, useRef } from "react";
import * as THREE from "three";
import type { DeckHandle } from "@/app/dj-ing/engine/engine";
import { DISC } from "@/app/dj-ing/engine/groove";
import { ARM, INNER_ALPHA, REST_ALPHA, alphaAt, radiusAt } from "@/app/dj-ing/input/arm";
import type { DeckController } from "@/app/dj-ing/input/deck-controller";
import { draggedPosition } from "@/app/dj-ing/input/fader";
import { PLATTER_RADIUS, zoneAt } from "@/app/dj-ing/input/platter";
import { LOOK } from "./brand";
import { type BoothFrame, wrapTau } from "./frame";
import { rimMaterial, vinylMaterial } from "./materials";
import { ARM_TUBE, HEADSHELL_ANGLE, MK7, PIVOT_TO_SPINDLE, RECORD_TOP, armHeading } from "./mk7";
import { StrobePhases } from "./strobe";
import {
  FINISHES,
  dialTexture,
  faceTexture,
  feltTexture,
  grooveDirectionTexture,
  grooveTexture,
  labelTexture,
  plateTexture,
  powerRingTexture,
  turnedMetalTexture,
} from "./textures";

type Props = {
  index: 0 | 1;
  deck: DeckHandle | null;
  controller: DeckController;
  frame: React.MutableRefObject<BoothFrame>;
  /** Where the deck stands, metres. */
  position: [number, number, number];
  /** The record is in someone's hand (being changed): the scene draws it elsewhere. */
  recordHidden?: () => boolean;
};

const TAU = 2 * Math.PI;
const { top: TOP, platter: P, arm: A, fader: F } = MK7;

// ── textures and materials shared by both decks ──────────────────────────────────────────────────────

type Shared = {
  plate: THREE.CanvasTexture;
  powerRing: THREE.CanvasTexture;
  turned: THREE.CanvasTexture;
  dial: THREE.CanvasTexture;
  felt: THREE.CanvasTexture;
  direction: THREE.DataTexture;
  start: THREE.CanvasTexture;
  s33: THREE.CanvasTexture;
  s45: THREE.CanvasTexture;
  range: THREE.CanvasTexture;
};

let shared: Shared | null = null;

function sharedTextures(): Shared {
  if (!shared) {
    const plate = plateTexture(LOOK.finish);
    // the plane sits inside the body's rounded edge: crop the plate's texture to match
    plate.repeat.set((MK7.width - 2 * MK7.corner) / MK7.width, (MK7.depth - 2 * MK7.corner) / MK7.depth);
    plate.offset.set(MK7.corner / MK7.width, MK7.corner / MK7.depth);
    shared = {
      plate,
      powerRing: powerRingTexture(),
      turned: turnedMetalTexture(),
      dial: dialTexture(),
      felt: feltTexture(),
      direction: grooveDirectionTexture(),
      start: faceTexture("START · STOP", MK7.startStop.w, MK7.startStop.d, { size: 2.6 }),
      s33: faceTexture("33", MK7.speed33.w, MK7.speed33.d, { size: 3, x: 6 }),
      s45: faceTexture("45", MK7.speed45.w, MK7.speed45.d, { size: 3, x: 6 }),
      range: faceTexture("×2", MK7.range.w, MK7.range.d, { size: 2.8, x: 5 }),
    };
  }
  return shared;
}

/** The vinyl's groove direction map, shared with the records in the air (Flights.tsx). */
export const sharedGrooveDirection = (): THREE.DataTexture => sharedTextures().direction;

/** Frees the shared textures when the booth closes. Used again, they upload again. */
export function disposeSharedTextures(): void {
  if (!shared) return;
  for (const texture of Object.values(shared)) texture.dispose();
  shared = null;
}

/** Hit areas: generous, invisible, still hit by the raycaster. */
const HIT = new THREE.MeshBasicMaterial({ visible: false });

const led = () => new THREE.MeshStandardMaterial({ color: "#3a100c", emissive: "#ff2a1a", emissiveIntensity: 0, roughness: 0.4 });

/** Pointer capture for a 3D object: its moves and release keep coming even when the pointer leaves it. */
const capture = (e: ThreeEvent<PointerEvent>) =>
  (e.target as unknown as { setPointerCapture(id: number): void }).setPointerCapture(e.pointerId);

const approach = (value: number, target: number, rate: number, dt: number) => value + (target - value) * (1 - Math.exp(-dt * rate));

/** Power knob indicator angles (atan2(z, x) on the plate), matching the printed OFF and ON. */
const POWER_OFF = -1.25;
const POWER_ON = 0.55;
const LEVER_DOWN = -0.16;
const LEVER_UP = 0.3;
/** The strobe window: on the power knob's platter side. */
const STROBE_DIR = Math.atan2(P.z - MK7.power.z, P.x - MK7.power.x);
const STROBE_AT = {
  x: MK7.power.x + Math.cos(STROBE_DIR) * MK7.strobe.radius,
  z: MK7.power.z + Math.sin(STROBE_DIR) * MK7.strobe.radius,
};
const STROBE_LIGHT = Math.atan2(STROBE_AT.z - P.z, STROBE_AT.x - P.x);
/** Where the stylus light points: the stylus on a record mid-way through. */
const LAMP_TARGET = (() => {
  const heading = armHeading(alphaAt(110));
  return { x: A.pivot.x + Math.cos(heading) * ARM.effectiveLength, z: A.pivot.z + Math.sin(heading) * ARM.effectiveLength };
})();
const LEVER_HEADING = Math.atan2(A.cueLever.toward.z - A.cueLever.z, A.cueLever.toward.x - A.cueLever.x);
const STYLUS_DROP = RECORD_TOP - A.height;
/** The rear stub and counterweight continue the tube's straight start backwards. */
const REAR = Math.atan2(-(ARM_TUBE[0][1] - ARM_TUBE[1][1]), -(ARM_TUBE[1][0] - ARM_TUBE[0][0]));

export default function Turntable({ index, deck, controller, frame, position, recordHidden }: Props) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => deck?.subscribe(refresh), [deck]);
  const current = deck?.current ?? null;

  const textures = useMemo(sharedTextures, []);
  const look = FINISHES[LOOK.finish];

  const rim = useMemo(rimMaterial, []);
  const vinyl = useMemo(() => vinylMaterial(textures.direction), [textures]);
  const groove = useMemo(() => grooveTexture(current?.map ?? null, current?.peaks ?? null), [current]);
  const label = useMemo(() => (current ? labelTexture(current.record) : null), [current]);
  useEffect(() => {
    vinyl.uniforms.uGroove.value = groove;
    return () => groove.dispose();
  }, [groove, vinyl]);
  useEffect(() => () => label?.dispose(), [label]);

  const mats = useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: look.body, metalness: look.metalness, roughness: look.roughness }),
      plate: new THREE.MeshStandardMaterial({ map: textures.plate, metalness: look.metalness, roughness: look.roughness }),
      satin: new THREE.MeshStandardMaterial({ color: "#121214", metalness: 0.55, roughness: 0.34 }),
      plastic: new THREE.MeshStandardMaterial({ color: "#19191b", metalness: 0.1, roughness: 0.6 }),
      dark: new THREE.MeshStandardMaterial({ color: "#0b0b0c", metalness: 0.2, roughness: 0.7 }),
      rubber: new THREE.MeshStandardMaterial({ color: "#0e0e0f", roughness: 0.92 }),
      chrome: new THREE.MeshStandardMaterial({ color: "#d4d4d2", metalness: 1, roughness: 0.18 }),
      turned: new THREE.MeshStandardMaterial({ map: textures.turned, metalness: 1, roughness: 0.3 }),
      felt: new THREE.MeshStandardMaterial({ map: textures.felt, roughness: 1, metalness: 0 }),
      edge: new THREE.MeshStandardMaterial({ color: "#0a0a0b", roughness: 0.25 }),
      label: new THREE.MeshStandardMaterial({ roughness: 0.55 }),
      ring: new THREE.MeshStandardMaterial({ map: textures.powerRing, roughness: 0.6, metalness: 0.2 }),
      dial: new THREE.MeshStandardMaterial({ map: textures.dial, roughness: 0.5, metalness: 0.3 }),
      start: new THREE.MeshStandardMaterial({ map: textures.start, roughness: 0.55 }),
      s33: new THREE.MeshStandardMaterial({ map: textures.s33, roughness: 0.55 }),
      s45: new THREE.MeshStandardMaterial({ map: textures.s45, roughness: 0.55 }),
      range: new THREE.MeshStandardMaterial({ map: textures.range, roughness: 0.55 }),
      button: new THREE.MeshStandardMaterial({ color: "#232325", roughness: 0.55 }),
      white: new THREE.MeshStandardMaterial({ color: "#e8e8e6", roughness: 0.4 }),
      wireRed: new THREE.MeshStandardMaterial({ color: "#a3241c", roughness: 0.45 }),
      wireViolet: new THREE.MeshStandardMaterial({ color: "#4a3477", roughness: 0.45 }),
      led33: led(),
      led45: led(),
      ledRange: led(),
      ledZero: led(),
      strobe: new THREE.MeshStandardMaterial({ color: "#2a0806", emissive: "#ff2a18", emissiveIntensity: 0, roughness: 0.3 }),
      lamp: new THREE.MeshStandardMaterial({ color: "#d8d6d0", emissive: "#fff3df", emissiveIntensity: 0, roughness: 0.3 }),
    }),
    [textures, look]
  );
  useEffect(() => {
    mats.label.map = label;
    mats.label.needsUpdate = true;
  }, [mats, label]);
  useEffect(
    () => () => {
      for (const m of Object.values(mats)) m.dispose();
      rim.material.dispose();
      vinyl.material.dispose();
    },
    [mats, rim, vinyl]
  );

  // the user's own brand files, if any (brand.ts)
  useEffect(() => {
    const loader = new THREE.TextureLoader();
    const loaded: THREE.Texture[] = [];
    const apply = (src: string | null, onto: THREE.MeshStandardMaterial) => {
      if (!src) return;
      loader.load(src, (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        loaded.push(texture);
        onto.map = texture;
        onto.needsUpdate = true;
      });
    };
    apply(LOOK.brand.slipmat, mats.felt);
    let plate: THREE.CanvasTexture | null = null;
    if (LOOK.brand.plate) {
      const image = new Image();
      image.onload = () => {
        plate = plateTexture(LOOK.finish, image);
        plate.repeat.copy(textures.plate.repeat);
        plate.offset.copy(textures.plate.offset);
        mats.plate.map = plate;
        mats.plate.needsUpdate = true;
      };
      image.src = LOOK.brand.plate;
    }
    return () => {
      for (const t of loaded) t.dispose();
      plate?.dispose();
    };
  }, [mats, textures]);
  const headshellBrand = useMemo(() => (LOOK.brand.headshell ? new THREE.TextureLoader().load(LOOK.brand.headshell) : null), []);
  useEffect(() => () => headshellBrand?.dispose(), [headshellBrand]);

  // ── geometry that isn't a plain primitive ────────────────────────────────────────────────────────

  const rimGeometry = useMemo(() => {
    const top = P.deck;
    const low = P.deck - P.rimDrop;
    const v = (r: number, y: number) => new THREE.Vector2(r, y);
    const points = [
      v(146, top),
      v(P.rimInner - 0.3, top),
      v(P.rimInner, top - 0.12),
      v(P.rimInner + 0.35, top - 0.3),
      v(P.rimOuter - 0.3, low + 0.25),
      v(P.rimOuter, low),
      v(P.radius - 0.05, low - 0.3),
      v(P.radius, low - 0.8),
      v(P.radius, P.lipBottom + 0.3),
      v(P.radius - 0.4, P.lipBottom),
      v(150, P.lipBottom),
    ];
    return new THREE.LatheGeometry(points, 360);
  }, []);

  const tubeGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(ARM_TUBE.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    return new THREE.TubeGeometry(curve, 80, 3.8, 14, false);
  }, []);

  /**
   * The headshell plate as on the MK7: narrow where it meets the collar, wider and rounded at the front,
   * two holes on its centre line through which the cartridge's wires show. Local x runs to the stylus (0).
   */
  const headshellGeometry = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-44, -6.4);
    s.lineTo(-9, -9.4);
    s.quadraticCurveTo(5, -10.2, 6.6, -4.6);
    s.lineTo(6.6, 4.6);
    s.quadraticCurveTo(5, 10.2, -9, 9.4);
    s.lineTo(-44, 6.4);
    s.closePath();
    for (const [x, rx] of [
      [-20, 4.4],
      [-8.5, 3.6],
    ]) {
      const hole = new THREE.Path();
      hole.absellipse(x, 0, rx, 2.5, 0, Math.PI * 2, true, 0);
      s.holes.push(hole);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.5, bevelSegments: 2, curveSegments: 18 });
    g.rotateX(-Math.PI / 2); // shape y → −z, the thickness goes up
    g.translate(0, -1.2, 0);
    return g;
  }, []);

  useEffect(
    () => () => {
      rimGeometry.dispose();
      tubeGeometry.dispose();
      headshellGeometry.dispose();
    },
    [rimGeometry, tubeGeometry, headshellGeometry]
  );

  // ── refs the frame loop writes ───────────────────────────────────────────────────────────────────

  const group = useRef<THREE.Group>(null);
  const recordNode = useRef<THREE.Group>(null);
  const slipmatNode = useRef<THREE.Group>(null);
  const yaw = useRef<THREE.Group>(null);
  const pitch = useRef<THREE.Group>(null);
  const faderCap = useRef<THREE.Group>(null);
  const powerCap = useRef<THREE.Group>(null);
  const lever = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.Group>(null);
  const spot = useRef<THREE.SpotLight>(null);
  const spotTarget = useRef<THREE.Object3D>(null);
  const buttons = useRef<Record<string, THREE.Object3D | null>>({});
  const pressed = useRef<Record<string, boolean>>({});
  const heading = useRef(armHeading(alphaAt(ARM.restRadius)));
  const strobe = useMemo(() => new StrobePhases(), []);
  const anim = useRef({ power: 1, lever: 0, lamp: 0, strobe: 1, lastTime: -1 });

  useEffect(() => {
    if (spot.current && spotTarget.current) spot.current.target = spotTarget.current;
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const view = frame.current.views[index];
    const sw = controller.switches;
    const a = anim.current;

    // platter and strobe: from the platter's own angle as heard
    if (view) {
      const heardDt = a.lastTime < 0 ? 0 : Math.max(0, view.time - a.lastTime);
      a.lastTime = view.time;
      strobe.update(view.thetaP, heardDt, sw.speed);
      rim.uniforms.uThetaP.value = wrapTau(view.thetaP);
      rim.uniforms.uBlur.value = Math.abs(view.wp) * dt;
      const v = strobe.velocity;
      rim.uniforms.uPhase.value.set(strobe.phase[0], strobe.phase[1], strobe.phase[2], strobe.phase[3]);
      rim.uniforms.uStrobeBlur.value.set(Math.abs(v[0]) * dt, Math.abs(v[1]) * dt, Math.abs(v[2]) * dt, Math.abs(v[3]) * dt);
      if (recordNode.current) recordNode.current.rotation.y = -wrapTau(view.thetaR);
    }
    // the record shows once it is heard on the platter, and not while a hand has it
    if (recordNode.current) recordNode.current.visible = Boolean(current && view?.loaded) && !(recordHidden?.() ?? false);
    // the slipmat goes with the record, slipping on the platter; bare, the engine turns the record body with the
    // platter, so the mat follows it without a jump when a record comes off
    if (view && slipmatNode.current) slipmatNode.current.rotation.y = -wrapTau(view.thetaR);
    a.strobe = approach(a.strobe, sw.power ? 1 : 0, 30, dt);
    rim.uniforms.uStrobe.value = a.strobe;
    rim.uniforms.uLight.value = STROBE_LIGHT;
    mats.strobe.emissiveIntensity = 2.2 * a.strobe;

    // the tonearm: the groove carries it while the needle is down, the controller otherwise
    const radius = controller.needleDown && view?.needle && view.radius !== null ? view.radius : controller.armRadius;
    heading.current = armHeading(alphaAt(radius));
    if (yaw.current) yaw.current.rotation.y = -heading.current;
    if (pitch.current) pitch.current.rotation.z = Math.asin((controller.lift * A.lift) / ARM.effectiveLength);

    if (faderCap.current) faderCap.current.position.z = F.zero + sw.fader.position * F.travel;

    a.power = approach(a.power, sw.power ? 1 : 0, 14, dt);
    if (powerCap.current) powerCap.current.rotation.y = -(POWER_OFF + (POWER_ON - POWER_OFF) * a.power);
    a.lever = approach(a.lever, sw.cueUp ? 1 : 0, 16, dt);
    if (lever.current) lever.current.rotation.z = LEVER_DOWN + (LEVER_UP - LEVER_DOWN) * a.lever;
    a.lamp = approach(a.lamp, sw.stylusLight ? 1 : 0, 12, dt);
    if (lamp.current) lamp.current.position.y = TOP + MK7.stylusLight.rise * a.lamp;
    mats.lamp.emissiveIntensity = sw.stylusLight && sw.power ? 3 * a.lamp : 0;
    if (spot.current) spot.current.intensity = sw.stylusLight && sw.power ? 0.06 * a.lamp : 0;

    const lit = (on: boolean) => (sw.power && on ? 2.4 : 0);
    mats.led33.emissiveIntensity = lit(sw.speed === 33 || sw.speed === 78);
    mats.led45.emissiveIntensity = lit(sw.speed === 45 || sw.speed === 78);
    mats.ledRange.emissiveIntensity = lit(sw.fader.range === 16);
    mats.ledZero.emissiveIntensity = lit(sw.fader.reset);

    for (const [key, node] of Object.entries(buttons.current)) {
      if (!node) continue;
      const rest = (node.userData.rest as number) ?? node.position.y;
      node.userData.rest = rest;
      node.position.y = rest - (pressed.current[key] ? (node.userData.travel as number) ?? 1 : 0);
    }
  });

  // ── hands ────────────────────────────────────────────────────────────────────────────────────────

  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const scratch = useMemo(
    () => ({ inv: new THREE.Matrix4(), o: new THREE.Vector3(), d: new THREE.Vector3(), ndc: new THREE.Vector2(), ray: new THREE.Raycaster() }),
    []
  );

  /** Where a ray meets the horizontal plane at height `y`, in the deck's mm. */
  const onPlane = (ray: THREE.Ray, y: number): { x: number; z: number } | null => {
    const g = group.current;
    if (!g) return null;
    scratch.inv.copy(g.matrixWorld).invert();
    scratch.o.copy(ray.origin).applyMatrix4(scratch.inv);
    scratch.d.copy(ray.direction).transformDirection(scratch.inv);
    if (Math.abs(scratch.d.y) < 1e-6) return null;
    const t = (y - scratch.o.y) / scratch.d.y;
    if (t < 0) return null;
    return { x: scratch.o.x + scratch.d.x * t, z: scratch.o.z + scratch.d.z * t };
  };

  /** The ray under a pointer sample (coalesced samples carry only client coordinates). */
  const rayAt = (clientX: number, clientY: number): THREE.Ray => {
    const rect = gl.domElement.getBoundingClientRect();
    scratch.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    scratch.ray.setFromCamera(scratch.ndc, camera);
    return scratch.ray.ray;
  };

  const cursor = (value: string) => {
    gl.domElement.style.cursor = value;
  };

  const heard = () => frame.current.views[index];

  // the record, the platter edge and the label
  const platterPointer = useRef<number | null>(null);
  const platterHandlers = {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      const g = controller.platter;
      if (g.active) return;
      const p = onPlane(e.ray, RECORD_TOP);
      if (!p) return;
      const x = p.x - P.x;
      const z = p.z - P.z;
      const zone = zoneAt(Math.hypot(x, z), controller.hasRecord);
      if (!zone) return;
      e.stopPropagation();
      capture(e);
      platterPointer.current = e.pointerId;
      g.down(zone, Math.atan2(z, x));
      cursor("grabbing");
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (e.pointerId !== platterPointer.current || !controller.platter.active) return;
      // every coalesced sample, so a fast scratch keeps its shape
      const native = e.nativeEvent;
      const samples = native.getCoalescedEvents?.() ?? [];
      for (const s of samples.length ? samples : [native]) {
        const p = onPlane(rayAt(s.clientX, s.clientY), RECORD_TOP);
        if (p) controller.platter.move(Math.atan2(p.z - P.z, p.x - P.x), s.timeStamp);
      }
    },
    onPointerUp: (e: ThreeEvent<PointerEvent>) => {
      if (e.pointerId !== platterPointer.current) return;
      platterPointer.current = null;
      controller.platter.up();
      cursor("grab");
    },
    onPointerCancel: (e: ThreeEvent<PointerEvent>) => platterHandlers.onPointerUp(e),
    onLostPointerCapture: (e: ThreeEvent<PointerEvent>) => platterHandlers.onPointerUp(e),
    onPointerOver: () => cursor(platterPointer.current === null ? "grab" : "grabbing"),
    onPointerOut: () => platterPointer.current === null && cursor(""),
  };

  // the arm, by its headshell or the front of its tube
  const armPointer = useRef<number | null>(null);
  const armOffset = useRef(0);
  const armAngle = (p: { x: number; z: number }) => Math.atan2(p.z - A.pivot.z, p.x - A.pivot.x);
  const armHandlers = {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      if (armPointer.current !== null) return;
      const p = onPlane(e.ray, A.height);
      if (!p) return;
      e.stopPropagation();
      capture(e);
      armPointer.current = e.pointerId;
      armOffset.current = armAngle(p) - heading.current;
      controller.grabArm(heard());
      cursor("grabbing");
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (e.pointerId !== armPointer.current) return;
      const p = onPlane(e.ray, A.height);
      if (!p) return;
      let alpha = PIVOT_TO_SPINDLE - (armAngle(p) - armOffset.current);
      alpha -= TAU * Math.floor(alpha / TAU + 0.5);
      controller.moveArm(radiusAt(Math.min(REST_ALPHA, Math.max(INNER_ALPHA, alpha))));
    },
    onPointerUp: (e: ThreeEvent<PointerEvent>) => {
      if (e.pointerId !== armPointer.current) return;
      armPointer.current = null;
      controller.releaseArm();
      cursor("grab");
    },
    onPointerCancel: (e: ThreeEvent<PointerEvent>) => armHandlers.onPointerUp(e),
    onLostPointerCapture: (e: ThreeEvent<PointerEvent>) => armHandlers.onPointerUp(e),
    onPointerOver: () => cursor(armPointer.current === null ? "grab" : "grabbing"),
    onPointerOut: () => armPointer.current === null && cursor(""),
  };

  // the pitch fader: 1:1 under the finger, Shift or a second finger for 10× finer, the wheel for 0.02%
  const faderDrag = useRef<{ id: number; z: number; from: number; fine: boolean; pointers: Set<number> } | null>(null);
  const faderPlane = TOP + 8;
  const faderHandlers = {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      capture(e);
      const d = faderDrag.current;
      if (d) {
        d.pointers.add(e.pointerId);
        return;
      }
      const p = onPlane(e.ray, faderPlane);
      if (!p) return;
      faderDrag.current = { id: e.pointerId, z: p.z, from: controller.switches.fader.position, fine: e.shiftKey, pointers: new Set([e.pointerId]) };
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      const d = faderDrag.current;
      if (!d || e.pointerId !== d.id) return;
      const p = onPlane(e.ray, faderPlane);
      if (!p) return;
      const fine = e.shiftKey || d.pointers.size > 1;
      if (fine !== d.fine) {
        // re-anchor, so switching precision never jumps the fader
        d.fine = fine;
        d.z = p.z;
        d.from = controller.switches.fader.position;
      }
      controller.setFader(draggedPosition(d.from, p.z - d.z, 2 * F.travel, fine));
    },
    onPointerUp: (e: ThreeEvent<PointerEvent>) => {
      const d = faderDrag.current;
      if (!d) return;
      d.pointers.delete(e.pointerId);
      if (e.pointerId === d.id || d.pointers.size === 0) faderDrag.current = null;
    },
    onPointerCancel: (e: ThreeEvent<PointerEvent>) => faderHandlers.onPointerUp(e),
    onLostPointerCapture: (e: ThreeEvent<PointerEvent>) => faderHandlers.onPointerUp(e),
    onWheel: (e: ThreeEvent<WheelEvent>) => {
      e.stopPropagation();
      if (e.deltaY !== 0) controller.stepPitch(e.deltaY > 0 ? 1 : -1);
    },
    onPointerOver: () => cursor("ns-resize"),
    onPointerOut: () => faderDrag.current === null && cursor(""),
  };

  /** A button that acts when pressed (as the MK7's do) and shows its travel while held. */
  const pressIds = useRef<Record<string, number>>({});
  const button = (key: string, onPress: () => void, onRelease?: () => void) => {
    const release = (e: ThreeEvent<PointerEvent>) => {
      if (!pressed.current[key] || pressIds.current[key] !== e.pointerId) return;
      pressed.current[key] = false;
      onRelease?.();
    };
    return {
      onPointerDown: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        if (pressed.current[key]) return;
        capture(e);
        pressed.current[key] = true;
        pressIds.current[key] = e.pointerId;
        onPress();
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onPointerOver: () => cursor("pointer"),
      onPointerOut: () => cursor(""),
    };
  };
  const node = (key: string, travel: number) => (el: THREE.Object3D | null) => {
    buttons.current[key] = el;
    if (el) el.userData.travel = travel;
  };

  const flat = { "rotation-x": -Math.PI / 2 } as const;

  return (
    <group ref={group} position={position} scale={0.001} name={`turntable_${index === 0 ? "A" : "B"}`}>
      {/* feet and body */}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * MK7.feet.inset.x, MK7.feet.height / 2, sz * MK7.feet.inset.z]} material={mats.rubber} castShadow>
            <cylinderGeometry args={[MK7.feet.radius, MK7.feet.radius + 2, MK7.feet.height, 48]} />
          </mesh>
        ))
      )}
      <RoundedBox
        name="body"
        args={[MK7.width, TOP - MK7.feet.height, MK7.depth]}
        radius={MK7.corner}
        smoothness={4}
        position={[0, (TOP + MK7.feet.height) / 2, 0]}
        material={mats.body}
        castShadow
        receiveShadow
      />
      <mesh {...flat} position={[0, TOP + 0.02, 0]} material={mats.plate} receiveShadow>
        <planeGeometry args={[MK7.width - 2 * MK7.corner, MK7.depth - 2 * MK7.corner]} />
      </mesh>

      {/* platter, slipmat, record, spindle */}
      <group name="platter" position={[P.x, 0, P.z]}>
        <mesh geometry={rimGeometry} material={rim.material} castShadow receiveShadow />
        <group ref={slipmatNode} name="slipmat">
          <mesh position={[0, P.deck + MK7.slipmat.thickness / 2, 0]} material={mats.felt} receiveShadow>
            <cylinderGeometry args={[MK7.slipmat.radius, MK7.slipmat.radius, MK7.slipmat.thickness, 128]} />
          </mesh>
        </group>
        <group ref={recordNode} name="record" visible={false}>
          <mesh {...flat} position={[0, RECORD_TOP, 0]} material={vinyl.material} receiveShadow>
            <ringGeometry args={[DISC.label - 0.5, DISC.edge, 256, 1]} />
          </mesh>
          <mesh position={[0, RECORD_TOP - MK7.record.thickness / 2, 0]} material={mats.edge}>
            <cylinderGeometry args={[DISC.edge, DISC.edge, MK7.record.thickness, 128, 1, true]} />
          </mesh>
          <mesh {...flat} position={[0, RECORD_TOP + MK7.record.labelLift, 0]} material={mats.label} receiveShadow>
            <circleGeometry args={[DISC.label, 96]} />
          </mesh>
        </group>
        <mesh position={[0, P.deck + MK7.spindle.height / 2, 0]} material={mats.chrome} castShadow>
          <cylinderGeometry args={[MK7.spindle.radius, MK7.spindle.radius, MK7.spindle.height, 24]} />
        </mesh>
        <mesh position={[0, P.deck + MK7.spindle.height, 0]} material={mats.chrome}>
          <sphereGeometry args={[MK7.spindle.radius, 16, 8, 0, TAU, 0, Math.PI / 2]} />
        </mesh>
        <mesh name="platterHit" position={[0, RECORD_TOP + 0.6, 0]} material={HIT} {...platterHandlers}>
          <cylinderGeometry args={[PLATTER_RADIUS + 8, PLATTER_RADIUS + 8, 1.2, 64]} />
        </mesh>
      </group>

      {/* 45 adapter in its holder, and the stylus light's empty rear socket */}
      <group position={[MK7.adapter45.x, TOP, MK7.adapter45.z]}>
        <mesh position={[0, 1.5, 0]} material={mats.plastic} castShadow>
          <cylinderGeometry args={[MK7.adapter45.radius, MK7.adapter45.radius + 0.6, 3, 64]} />
        </mesh>
        <mesh {...flat} position={[0, 3.02, 0]} material={mats.dark}>
          <ringGeometry args={[3.8, MK7.adapter45.radius - 4, 64]} />
        </mesh>
        <mesh {...flat} position={[0, 3.03, 0]} material={mats.rubber}>
          <circleGeometry args={[3.8, 24]} />
        </mesh>
      </group>
      <group position={[MK7.rearSocket.x, TOP, MK7.rearSocket.z]}>
        <mesh {...flat} position={[0, 0.3, 0]} material={mats.satin}>
          <ringGeometry args={[4.2, 6.4, 32]} />
        </mesh>
        <mesh {...flat} position={[0, 0.31, 0]} material={mats.rubber}>
          <circleGeometry args={[4.2, 24]} />
        </mesh>
      </group>

      {/* power knob on the strobe tower, and the strobe window */}
      <group name="powerKnob" position={[MK7.power.x, TOP, MK7.power.z]}>
        <mesh position={[0, 3.5, 0]} material={mats.plastic} castShadow>
          <cylinderGeometry args={[MK7.power.radius, MK7.power.radius + 0.4, 7, 64]} />
        </mesh>
        <mesh {...flat} position={[0, 7.02, 0]} material={mats.ring}>
          <circleGeometry args={[MK7.power.radius, 64]} />
        </mesh>
        <group ref={powerCap}>
          <mesh position={[0, MK7.power.height / 2, 0]} material={mats.satin} castShadow>
            <cylinderGeometry args={[MK7.power.cap, MK7.power.cap, MK7.power.height, 64]} />
          </mesh>
          <mesh {...flat} position={[0, MK7.power.height + 0.02, 0]} material={mats.turned}>
            <circleGeometry args={[MK7.power.cap - 0.6, 64]} />
          </mesh>
          <mesh position={[6.4, MK7.power.height + 0.1, 0]} material={mats.dark}>
            <boxGeometry args={[6, 0.2, 0.9]} />
          </mesh>
        </group>
        <mesh name="powerHit" position={[0, 8, 0]} material={HIT} {...button("power", () => controller.togglePower())}>
          <cylinderGeometry args={[19, 19, 18, 24]} />
        </mesh>
      </group>
      <mesh
        {...flat}
        position={[MK7.power.x, TOP + 0.4, MK7.power.z]}
        material={mats.strobe}
        rotation-z={0}
      >
        <ringGeometry args={[MK7.strobe.radius - 0.9, MK7.strobe.radius + 0.9, 24, 1, -STROBE_DIR + MK7.strobe.from, MK7.strobe.to - MK7.strobe.from]} />
      </mesh>

      {/* START · STOP and the speed buttons */}
      <mesh position={[MK7.startStop.x, TOP + 0.5, MK7.startStop.z]} material={mats.dark}>
        <boxGeometry args={[MK7.startStop.w + 2.8, 1, MK7.startStop.d + 2.8]} />
      </mesh>
      <group ref={node("start", 1.4)} name="startStop" position={[MK7.startStop.x, TOP + 2.2, MK7.startStop.z]}>
        <RoundedBox args={[MK7.startStop.w, 4, MK7.startStop.d]} radius={1.2} smoothness={3} material={mats.button} castShadow />
        <mesh {...flat} position={[0, 2.01, 0]} material={mats.start}>
          <planeGeometry args={[MK7.startStop.w - 2.4, MK7.startStop.d - 2.4]} />
        </mesh>
      </group>
      <mesh
        name="startStopHit"
        position={[MK7.startStop.x, TOP + 6, MK7.startStop.z]}
        material={HIT}
        {...button("start", () => controller.toggleRun(performance.now()))}
      >
        <boxGeometry args={[MK7.startStop.w + 6, 14, MK7.startStop.d + 6]} />
      </mesh>
      <mesh position={[MK7.speedFrame.x, TOP + 0.4, MK7.speedFrame.z]} material={mats.dark}>
        <boxGeometry args={[MK7.speedFrame.w, 0.8, MK7.speedFrame.d]} />
      </mesh>
      {(
        [
          [33, MK7.speed33, mats.s33, mats.led33],
          [45, MK7.speed45, mats.s45, mats.led45],
        ] as const
      ).map(([speed, at, face, light]) => (
        <group key={speed}>
          <group ref={node(`s${speed}`, 0.8)} name={`speed${speed}`} position={[at.x, TOP + 1.4, at.z]}>
            <RoundedBox args={[at.w, 2.4, at.d]} radius={0.7} smoothness={3} material={mats.button} />
            <mesh {...flat} position={[0, 1.21, 0]} material={face}>
              <planeGeometry args={[at.w - 1, at.d - 1]} />
            </mesh>
            <mesh position={[5, 1.3, 0]} material={light}>
              <boxGeometry args={[5.6, 0.3, 1.3]} />
            </mesh>
          </group>
          <mesh
            position={[at.x, TOP + 5, at.z]}
            material={HIT}
            {...button(
              `s${speed}`,
              () => controller.pressSpeed(speed, true),
              () => controller.pressSpeed(speed, false)
            )}
          >
            <boxGeometry args={[at.w + 2, 12, at.d + 7]} />
          </mesh>
        </group>
      ))}

      {/* the stylus light: pops up from its front socket and lights the stylus */}
      <mesh {...flat} position={[MK7.stylusLight.x, TOP + 0.3, MK7.stylusLight.z]} material={mats.satin}>
        <ringGeometry args={[MK7.stylusLight.radius, MK7.stylusLight.radius + 1.4, 32]} />
      </mesh>
      <group ref={lamp} name="stylusLight" position={[MK7.stylusLight.x, TOP, MK7.stylusLight.z]}>
        <mesh position={[0, -MK7.stylusLight.rise / 2 + 2, 0]} material={mats.satin} castShadow>
          <cylinderGeometry args={[MK7.stylusLight.radius, MK7.stylusLight.radius, MK7.stylusLight.rise + 4, 32]} />
        </mesh>
        <mesh position={[0, 4.05, 0]} rotation-x={-Math.PI / 2} material={mats.lamp}>
          <circleGeometry args={[MK7.stylusLight.radius - 1.6, 24]} />
        </mesh>
        <spotLight
          ref={spot}
          position={[0, 6, 0]}
          angle={0.42}
          penumbra={0.7}
          distance={0.45}
          decay={2}
          intensity={0}
          color="#fff3df"
        />
        <mesh position={[0, 6, 0]} material={HIT} {...button("lamp", () => controller.toggleStylusLight())}>
          <cylinderGeometry args={[11, 11, 30, 16]} />
        </mesh>
      </group>
      <object3D ref={spotTarget} position={[LAMP_TARGET.x, RECORD_TOP, LAMP_TARGET.z]} />

      {/* the tonearm's base, rest, cue lever and anti-skating dial */}
      <group position={[A.bezel.x, TOP, A.bezel.z]}>
        <mesh {...flat} position={[0, 0.04, 0]} material={mats.dark}>
          <circleGeometry args={[A.bezel.radius - 1, 96]} />
        </mesh>
        <mesh rotation-x={Math.PI / 2} position={[0, 0.5, 0]} material={mats.satin}>
          <torusGeometry args={[A.bezel.radius - 0.6, 0.8, 8, 128]} />
        </mesh>
      </group>
      <group position={[A.pivot.x, TOP, A.pivot.z]}>
        <mesh position={[0, 6, 0]} material={mats.satin} castShadow>
          <cylinderGeometry args={[A.turret, A.turret + 1, 12, 64]} />
        </mesh>
        <mesh position={[0, 14, 0]} material={mats.plastic} castShadow>
          <cylinderGeometry args={[24, 24, 4, 64]} />
        </mesh>
        <mesh position={[0, (16 + A.height - TOP - 6) / 2, 0]} material={mats.satin} castShadow>
          <cylinderGeometry args={[10, 10, A.height - TOP - 22, 32]} />
        </mesh>
      </group>
      <group position={[A.rest.x, TOP, A.rest.z]}>
        <mesh position={[0, (A.height - TOP - 6) / 2, 0]} material={mats.satin} castShadow>
          <cylinderGeometry args={[2.4, 3.2, A.height - TOP - 6, 16]} />
        </mesh>
        <mesh position={[0, A.height - TOP - 5, 0]} material={mats.plastic}>
          <boxGeometry args={[10, 2.4, 7]} />
        </mesh>
      </group>
      <group position={[A.cueLever.x, TOP, A.cueLever.z]}>
        <mesh position={[0, 6, 0]} material={mats.satin} castShadow>
          <boxGeometry args={[9, 12, 9]} />
        </mesh>
        <group rotation-y={-LEVER_HEADING} position={[0, 11, 0]}>
          <group ref={lever} name="cueLever">
            <mesh position={[20, 0, 0]} material={mats.satin} castShadow>
              <boxGeometry args={[40, 2.2, 3.2]} />
            </mesh>
            <RoundedBox args={[11, 3, 5.5]} radius={1} smoothness={2} position={[40, 0.4, 0]} material={mats.satin} />
            <mesh position={[24, 0, 0]} material={HIT} {...button("cue", () => controller.toggleCue(heard()))}>
              <boxGeometry args={[56, 22, 22]} />
            </mesh>
          </group>
        </group>
      </group>
      <group position={[A.antiSkate.x, TOP, A.antiSkate.z]}>
        <mesh position={[0, 3, 0]} material={mats.satin} castShadow>
          <cylinderGeometry args={[A.antiSkate.radius, A.antiSkate.radius, 6, 48]} />
        </mesh>
        <mesh {...flat} position={[0, 6.02, 0]} material={mats.dial}>
          <circleGeometry args={[A.antiSkate.radius - 0.4, 48]} />
        </mesh>
      </group>

      {/* the arm itself: turns about its pivot (yaw), lifts about it (pitch) */}
      <group ref={yaw} name="tonearm" position={[A.pivot.x, A.height, A.pivot.z]}>
        <mesh material={mats.satin} castShadow>
          <cylinderGeometry args={[8.5, 8.5, 12, 32]} />
        </mesh>
        <group position={[-9.5, 7, -2]} rotation-y={1.122}>
          <mesh material={mats.satin} castShadow>
            <boxGeometry args={[62, 5, 9.6]} />
          </mesh>
          <mesh position={[9.5, 2.6, 0]} material={mats.chrome}>
            <cylinderGeometry args={[2.6, 2.6, 0.8, 24]} />
          </mesh>
        </group>
        <group ref={pitch}>
          <mesh geometry={tubeGeometry} material={mats.satin} castShadow />
          <group rotation-y={REAR}>
            <mesh position={[20, 0, 0]} rotation-z={Math.PI / 2} material={mats.satin} castShadow>
              <cylinderGeometry args={[3.8, 3.8, 40, 16]} />
            </mesh>
            <mesh position={[38, 0, 0]} rotation-z={Math.PI / 2} material={mats.plastic} castShadow>
              <cylinderGeometry args={[12.4, 12.4, 4, 48]} />
            </mesh>
            <mesh position={[54.5, 0, 0]} rotation-z={Math.PI / 2} material={mats.satin} castShadow>
              <cylinderGeometry args={[11.6, 11.6, 29, 48]} />
            </mesh>
          </group>
          <group name="headshell" position={[ARM.effectiveLength, 0, 0]} rotation-y={-HEADSHELL_ANGLE}>
            <mesh position={[-54, 0, 0]} rotation-z={Math.PI / 2} material={mats.satin} castShadow>
              <cylinderGeometry args={[4.6, 4.6, 21, 24]} />
            </mesh>
            <mesh geometry={headshellGeometry} material={mats.satin} castShadow />
            {headshellBrand && (
              <mesh {...flat} position={[-32, 1.25, 0]}>
                <planeGeometry args={[18, 5]} />
                <meshStandardMaterial map={headshellBrand} transparent roughness={0.5} />
              </mesh>
            )}
            {/* the cartridge under the plate, and its lead wires showing through the holes */}
            <mesh position={[-11, -8, 0]} material={mats.plastic} castShadow>
              <boxGeometry args={[24, 12.8, 15]} />
            </mesh>
            <mesh position={[-20, -1.7, 0]} material={mats.wireRed}>
              <boxGeometry args={[7, 0.6, 3.4]} />
            </mesh>
            <mesh position={[-8.5, -1.7, 0]} material={mats.wireViolet}>
              <boxGeometry args={[5.6, 0.6, 3.4]} />
            </mesh>
            <mesh position={[-1.5, STYLUS_DROP + 1.6, 0]} rotation-z={0.9} material={mats.chrome}>
              <cylinderGeometry args={[0.25, 0.4, 3.6, 8]} />
            </mesh>
            <mesh position={[-4, 1, -16]} rotation-x={0.3} material={mats.satin} castShadow>
              <boxGeometry args={[4, 1.2, 15]} />
            </mesh>
          </group>
          <mesh name="tonearmHit" position={[180, -4, -12]} material={HIT} {...armHandlers}>
            <boxGeometry args={[130, 30, 66]} />
          </mesh>
        </group>
      </group>

      {/* pitch: range button, fader, the 0 LED and reset */}
      <mesh position={[MK7.range.x, TOP + 0.4, MK7.range.z]} material={mats.dark}>
        <boxGeometry args={[MK7.range.w + 1.8, 0.8, MK7.range.d + 1.6]} />
      </mesh>
      <group ref={node("range", 0.7)} name="pitchRange" position={[MK7.range.x, TOP + 1.3, MK7.range.z]}>
        <RoundedBox args={[MK7.range.w, 2.2, MK7.range.d]} radius={0.6} smoothness={2} material={mats.button} />
        <mesh {...flat} position={[0, 1.11, 0]} material={mats.range}>
          <planeGeometry args={[MK7.range.w - 1, MK7.range.d - 1]} />
        </mesh>
        <mesh position={[4.6, 1.2, 0]} material={mats.ledRange}>
          <boxGeometry args={[5, 0.3, 1.3]} />
        </mesh>
      </group>
      <mesh position={[MK7.range.x, TOP + 5, MK7.range.z]} material={HIT} {...button("range", () => controller.toggleRange())}>
        <boxGeometry args={[MK7.range.w + 6, 12, MK7.range.d + 7]} />
      </mesh>

      <mesh position={[F.x, TOP + 0.7, F.z]} material={mats.plastic} receiveShadow>
        <boxGeometry args={[F.frame.w, 1.4, F.frame.d]} />
      </mesh>
      <mesh position={[F.x, TOP + 0.75, F.z]} material={mats.rubber}>
        <boxGeometry args={[F.slot.w, 1.42, F.slot.d]} />
      </mesh>
      <group ref={faderCap} name="pitchFader" position={[F.x, TOP + 1.4, F.zero]}>
        <RoundedBox args={[F.cap.w, 6, F.cap.d]} radius={1.2} smoothness={3} position={[0, 3, 0]} material={mats.plastic} castShadow />
        <RoundedBox args={[F.cap.w, 2.6, 8]} radius={0.9} smoothness={2} position={[0, 7, 0]} material={mats.satin} castShadow />
        <mesh position={[0, 8.32, 0]} material={mats.white}>
          <boxGeometry args={[F.cap.w + 0.1, 0.12, 0.9]} />
        </mesh>
      </group>
      <mesh name="pitchFaderHit" position={[F.x, TOP + 6, F.z]} material={HIT} {...faderHandlers}>
        <boxGeometry args={[F.frame.w + 14, 16, F.frame.d + 10]} />
      </mesh>
      <mesh position={[MK7.centerLed.x, TOP + 0.25, MK7.centerLed.z]} material={mats.ledZero}>
        <boxGeometry args={[4.6, 0.5, 1.9]} />
      </mesh>
      <group ref={node("reset", 0.8)} name="pitchReset" position={[MK7.reset.x, TOP, MK7.reset.z]}>
        <mesh position={[0, 1.75, 0]} material={mats.satin} castShadow>
          <cylinderGeometry args={[MK7.reset.radius, MK7.reset.radius + 0.3, 3.5, 48]} />
        </mesh>
        <mesh {...flat} position={[0, 3.52, 0]} material={mats.turned}>
          <circleGeometry args={[MK7.reset.radius - 0.5, 48]} />
        </mesh>
      </group>
      <mesh position={[MK7.reset.x, TOP + 5, MK7.reset.z]} material={HIT} {...button("reset", () => controller.toggleReset())}>
        <cylinderGeometry args={[11, 11, 12, 24]} />
      </mesh>
    </group>
  );
}
