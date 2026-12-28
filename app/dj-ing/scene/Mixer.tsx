"use client";

/**
 * The Ecler WARM4 in 3D, at real size, from warm4.ts: brushed black faceplate between beech cheeks, 35
 * aluminium-capped pots on knurled skirts, 11 latching rubber buttons, 9 lever switches, six 12-LED meters,
 * the sockets and the faceplate screws. It plays the same mixer as the HTML panel (engine MixerHandle):
 * every change made here shows there and back.
 *
 * Moving parts hang from named nodes, so a Blender model can replace the drawn ones without touching the
 * logic: `knob_<id>` (turns about y by −knobAngle), `button_<id>` (its `cap` child sinks when engaged),
 * `switch_<id>` (its `lever` child slides along the slot). Ids are the mixer's, dot as underscore:
 * `knob_ch2_bass`, `button_ch3_pfl`, `switch_meter`. The knobs are drawn instanced from those nodes.
 *
 * Knobs: drag up to turn clockwise, Shift for 10× finer, wheel 1% a notch, double-click for the default
 * (never on a channel volume). Buttons: press. Switches: press the side you want it to go to.
 */

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { MixerConfig } from "@/app/dj-ing/engine/mixer-config";
import {
  CHANNELS,
  CHANNEL_METER_DB,
  MAIN_METER_DB,
  METER,
  type MixerControls,
  VISUAL_ONLY,
  defaultControls,
  knobReading,
  ledsLit,
} from "@/app/dj-ing/engine/mixer-controls";
import type { MixerHandle } from "@/app/dj-ing/engine/mixer-handle";
import { draggedKnob, knobAngle, steppedKnob } from "@/app/dj-ing/input/knob";
import type { BoothFrame } from "./frame";
import { grooveDirectionTexture } from "./textures";
import {
  BUTTON,
  BUTTONS,
  JACKS,
  KNOB,
  KNOBS,
  LED,
  METERS,
  POWER_LED,
  SCREWS,
  SUB_LEDS,
  SWITCHES,
  WARM4,
  type KnobId,
  type KnobSize,
  type KnobSpot,
  type SwitchSpot,
  knobHitRadius,
  ledZ,
  nodeName,
} from "./warm4";
import { panelTexture, woodTexture } from "./warm4-textures";

type Props = {
  /** The mixer once the audio runs; before that the panel shows `initial` and does nothing. */
  mixer: MixerHandle | null;
  initial: MixerControls;
  config: MixerConfig;
  frame: React.MutableRefObject<BoothFrame>;
  /** While a knob is turned: what it is and what it reads. Null when it is let go. */
  onReadout?: (text: string | null) => void;
  /** Whether the readout gives the knob's reading (dB, %) or only its name, as the faceplate does. */
  values?: boolean;
};

const TOP = WARM4.top;
const DEFAULTS = defaultControls();
const SIZES: KnobSize[] = ["s", "m", "l"];
const HIT = new THREE.MeshBasicMaterial({ visible: false });
const capture = (e: ThreeEvent<PointerEvent>) =>
  (e.target as unknown as { setPointerCapture(id: number): void }).setPointerCapture(e.pointerId);
const approach = (value: number, target: number, rate: number, dt: number) => value + (target - value) * (1 - Math.exp(-dt * rate));

// ── geometry ─────────────────────────────────────────────────────────────────────────────────────────

/** Makes every part of a merged geometry agree on attributes: non-indexed, with normals and uvs. */
function tidy(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (!out.getAttribute("uv")) out.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((out.getAttribute("position").count) * 2), 2));
  if (!out.getAttribute("normal")) out.computeVertexNormals();
  for (const name of Object.keys(out.attributes)) if (!["position", "normal", "uv"].includes(name)) out.deleteAttribute(name);
  return out;
}

/**
 * One knob, in its own frame (y up from the panel, 12 o'clock towards −z), as groups for its materials:
 * 0 knurled skirt, 1 its chamfered shoulder, 2 the white pointer on the shoulder, 3 the cap's side,
 * 4 the cap's spun top (planar uvs, for concentric anisotropy), 5 the line on the cap.
 */
function knobGeometry(size: KnobSize): THREE.BufferGeometry {
  const k = KNOB[size];
  const rs = k.skirt / 2;
  const rc = k.cap / 2;
  const chamfer = 1.4;
  const knurlH = k.shoulder - chamfer;
  const coneH = size === "l" ? 1.1 : 0.7;
  const capH = k.height - k.shoulder - coneH;

  const teeth = size === "l" ? 64 : size === "m" ? 48 : 40;
  const shape = new THREE.Shape();
  const steps = teeth * 4;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = rs - 0.34 * (0.5 - 0.5 * Math.cos(a * teeth));
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const knurl = new THREE.ExtrudeGeometry(shape, { depth: knurlH, bevelEnabled: false, curveSegments: 1 });
  knurl.rotateX(-Math.PI / 2);

  const shoulderTop = rc + 0.9;
  const shoulder = new THREE.CylinderGeometry(shoulderTop, rs - 0.25, chamfer, 72, 1, false);
  shoulder.translate(0, knurlH + chamfer / 2, 0);

  // the pointer: a white triangle on the shoulder at 12 o'clock, tip outwards
  const heightAt = (r: number) => knurlH + chamfer * ((rs - 0.25 - r) / (rs - 0.25 - shoulderTop)) + 0.04;
  const tip = rs - 0.55;
  const base = shoulderTop + 0.35;
  const half = size === "l" ? 1.5 : size === "m" ? 1.15 : 0.9;
  const tri = new THREE.BufferGeometry();
  tri.setAttribute(
    "position",
    // wound anticlockwise seen from above, so it faces up
    new THREE.Float32BufferAttribute([0, heightAt(tip), -tip, -half, heightAt(base), -base, half, heightAt(base), -base], 3)
  );
  tri.computeVertexNormals();

  const side = new THREE.CylinderGeometry(rc, rc, capH, 72, 1, true);
  side.translate(0, k.shoulder + capH / 2, 0);

  const top = new THREE.CircleGeometry(rc, 72);
  top.rotateX(-Math.PI / 2);
  const pos = top.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    pos.setY(i, k.shoulder + capH + coneH * (1 - r / rc));
  }
  top.computeVertexNormals();

  const len = rc * 0.48;
  const line = new THREE.BoxGeometry(size === "l" ? 0.8 : 0.6, 0.12, len);
  line.translate(0, k.shoulder + capH + coneH * 0.28 + 0.06, -(rc * 0.95 - len / 2));

  const merged = mergeGeometries([knurl, shoulder, tri, side, top, line].map(tidy), true);
  if (!merged) throw new Error("knob geometry");
  return merged;
}

/** A rubber button cap: a rounded dome on a short barrel. */
function capGeometry(): THREE.BufferGeometry {
  const r = BUTTON.cap / 2;
  const h = BUTTON.height;
  // bottom to top, so the faces look outwards
  const points = [
    new THREE.Vector2(r, -BUTTON.down - 0.6),
    new THREE.Vector2(r, h - 1.4),
    new THREE.Vector2(r * 0.85, h - 0.6),
    new THREE.Vector2(r * 0.55, h - 0.18),
    new THREE.Vector2(0, h),
  ];
  return new THREE.LatheGeometry(points, 40);
}

/** A faceplate screw: pan head with a cross. Groups: 0 head, 1 the cross. */
function screwGeometry(): THREE.BufferGeometry {
  const head = new THREE.CylinderGeometry(2.6, 2.9, 0.9, 28);
  head.translate(0, 0.45, 0);
  const a = new THREE.BoxGeometry(3.6, 0.3, 0.55);
  a.translate(0, 0.92, 0);
  const b = new THREE.BoxGeometry(0.55, 0.3, 3.6);
  b.translate(0, 0.92, 0);
  const cross = mergeGeometries([tidy(a), tidy(b)]);
  const merged = mergeGeometries([tidy(head), cross ?? tidy(a)], true);
  if (!merged) throw new Error("screw geometry");
  return merged;
}

/** A box whose top face's uvs run along z, so the wood's grain runs down the cheek's length. */
function cheekGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(width, height, depth);
  const uv = g.getAttribute("uv");
  // faces in order +x, −x, +y, −y, +z, −z; 4 vertices each. Turn the top's and bottom's uvs a quarter.
  for (const face of [2, 3])
    for (let v = face * 4; v < face * 4 + 4; v++) {
      const u = uv.getX(v);
      uv.setXY(v, 1 - uv.getY(v), u);
    }
  return g;
}

// ── materials ───────────────────────────────────────────────────────────────────────────────────────

/**
 * The faceplate: brushed (anisotropic along x), metallic where it is bare aluminium and not where it is
 * printed: the ink is paint, so it reads white, not grey metal.
 */
function panelMaterial(map: THREE.Texture): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ map, metalness: 0.6, roughness: 0.4, anisotropy: 0.65 });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nfloat dj_ink = smoothstep(0.18, 0.45, dot(diffuseColor.rgb, vec3(0.3333)));\nroughnessFactor = mix(roughnessFactor, 0.62, dj_ink);"
      )
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - dj_ink;");
  };
  m.customProgramCacheKey = () => "dj-warm4-panel";
  return m;
}

const LED_COLOR = {
  green: new THREE.Color("#5be37a").multiplyScalar(1.5),
  amber: new THREE.Color("#f5b83d").multiplyScalar(1.5),
  red: new THREE.Color("#ff5a4a").multiplyScalar(1.6),
  off: new THREE.Color("#17130f"),
};
const tone = (db: number) => (db > 4 ? LED_COLOR.red : db > 0 ? LED_COLOR.amber : LED_COLOR.green);

/** The six LED columns: channels 1–4, then the main meter's left and right. */
const COLUMNS = [
  ...CHANNELS.map((n) => ({ x: METERS.channel(n).x, scale: CHANNEL_METER_DB })),
  { x: METERS.main.left, scale: MAIN_METER_DB },
  { x: METERS.main.right, scale: MAIN_METER_DB },
];

export default function Mixer({ mixer, initial, config, frame, onReadout, values = true }: Props) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const gl = useThree((s) => s.gl);
  const controls = mixer?.controls ?? initial;
  const live = useRef({ mixer, config, onReadout, values });
  live.current = { mixer, config, onReadout, values };

  // ── textures, materials, geometry ────────────────────────────────────────────────────────────────
  const assets = useMemo(() => {
    const panel = panelTexture();
    const wood = woodTexture();
    const direction = grooveDirectionTexture();
    const black = new THREE.MeshStandardMaterial({ color: "#0f0f10", roughness: 0.42, metalness: 0.25 });
    const mats = {
      panel: panelMaterial(panel),
      body: new THREE.MeshStandardMaterial({ color: "#151516", roughness: 0.55, metalness: 0.45 }),
      wood: new THREE.MeshStandardMaterial({ map: wood, roughness: 0.62, metalness: 0 }),
      rubber: new THREE.MeshStandardMaterial({ color: "#0a0a0a", roughness: 0.92 }),
      black,
      white: new THREE.MeshStandardMaterial({ color: "#f1f1ec", roughness: 0.5 }),
      aluSide: new THREE.MeshStandardMaterial({ color: "#c7c7c3", metalness: 1, roughness: 0.32 }),
      aluTop: new THREE.MeshPhysicalMaterial({ color: "#d8d8d4", metalness: 1, roughness: 0.24, anisotropy: 0.9, anisotropyMap: direction }),
      ink: new THREE.MeshStandardMaterial({ color: "#121212", roughness: 0.6 }),
      chrome: new THREE.MeshStandardMaterial({ color: "#d9d9d6", metalness: 1, roughness: 0.18 }),
      dark: new THREE.MeshStandardMaterial({ color: "#060607", roughness: 0.85 }),
      screw: new THREE.MeshStandardMaterial({ color: "#2b2b2d", metalness: 0.7, roughness: 0.38 }),
      capOff: new THREE.MeshStandardMaterial({ color: "#d6d6d0", roughness: 0.58 }),
      capOn: new THREE.MeshStandardMaterial({ color: "#f1e6da", roughness: 0.5, emissive: "#ff8a2a", emissiveIntensity: 1.15 }),
      lever: new THREE.MeshStandardMaterial({ color: "#e4e4e1", metalness: 1, roughness: 0.2 }),
      leverDark: new THREE.MeshStandardMaterial({ color: "#1d1d1e", metalness: 0.6, roughness: 0.35 }),
      led: new THREE.MeshBasicMaterial({ toneMapped: false }),
      power: new THREE.MeshStandardMaterial({ color: "#0d2a14", emissive: "#2bff6a", emissiveIntensity: 0, roughness: 0.3 }),
      subLed: new THREE.MeshStandardMaterial({ color: "#1c1c1d", roughness: 0.3 }),
      insulatorL: new THREE.MeshStandardMaterial({ color: "#ececea", roughness: 0.5 }),
      insulatorR: new THREE.MeshStandardMaterial({ color: "#c4261f", roughness: 0.5 }),
    };
    const knobMats = [black, black, mats.white, mats.aluSide, mats.aluTop, mats.ink];
    const geo = {
      cap: capGeometry(),
      collar: new THREE.CylinderGeometry(BUTTON.collar / 2, BUTTON.collar / 2, 1.2, 40),
      screw: screwGeometry(),
      led: new THREE.BoxGeometry(LED.size[0], 0.35, LED.size[1]),
      cheek: cheekGeometry(WARM4.cheek.width, TOP + WARM4.cheek.over - 2, WARM4.depth),
    };
    // one instanced mesh per knob size, its instances in KNOBS order
    const knobSet = (size: KnobSize) => {
      const spots = KNOBS.filter((k) => k.size === size);
      const mesh = new THREE.InstancedMesh(knobGeometry(size), knobMats as THREE.Material[], spots.length);
      mesh.name = `knobs_${size}`;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      return { mesh, spots };
    };
    const knobs: Record<KnobSize, { mesh: THREE.InstancedMesh; spots: KnobSpot[] }> = { s: knobSet("s"), m: knobSet("m"), l: knobSet("l") };
    const screws = new THREE.InstancedMesh(geo.screw, [mats.screw, mats.dark], SCREWS.length);
    const m = new THREE.Matrix4();
    SCREWS.forEach(([x, z], i) => screws.setMatrixAt(i, m.makeTranslation(x, TOP, z)));
    screws.frustumCulled = false;
    const leds = new THREE.InstancedMesh(geo.led, mats.led, COLUMNS.length * LED.count);
    COLUMNS.forEach((col, c) =>
      col.scale.forEach((_, i) => {
        leds.setMatrixAt(c * LED.count + i, m.makeTranslation(col.x, TOP + 0.18, ledZ(i)));
        leds.setColorAt(c * LED.count + i, LED_COLOR.off);
      })
    );
    leds.frustumCulled = false;
    return { panel, wood, direction, mats, geo, knobs, screws, leds };
  }, []);

  useEffect(
    () => () => {
      const { panel, wood, direction, mats, geo, knobs, screws, leds } = assets;
      [panel, wood, direction].forEach((t) => t.dispose());
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geo).forEach((g) => g.dispose());
      Object.values(knobs).forEach(({ mesh }) => {
        mesh.geometry.dispose();
        mesh.dispose();
      });
      screws.dispose();
      leds.dispose();
    },
    [assets]
  );

  // ── knobs: the named nodes turn, the instances follow ────────────────────────────────────────────
  const knobNodes = useRef<Partial<Record<KnobId, THREE.Group>>>({});
  const knobSlot = useMemo(() => {
    const slots = new Map<string, { mesh: THREE.InstancedMesh; index: number }>();
    for (const size of SIZES) assets.knobs[size].spots.forEach((s, index) => slots.set(s.id, { mesh: assets.knobs[size].mesh, index }));
    return slots;
  }, [assets]);

  const place = (id: KnobId, p: number) => {
    const node = knobNodes.current[id];
    const slot = knobSlot.get(id);
    if (!node || !slot) return;
    node.rotation.y = -knobAngle(p);
    node.updateMatrix();
    slot.mesh.setMatrixAt(slot.index, node.matrix);
    slot.mesh.instanceMatrix.needsUpdate = true;
  };
  const placeRef = useRef(place);
  placeRef.current = place;

  useLayoutEffect(() => {
    for (const k of KNOBS) placeRef.current(k.id, controls[k.id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mixer: after that, changes come by subscription
  }, [mixer]);

  useEffect(() => {
    if (!mixer) return;
    return mixer.subscribe((id) => {
      if (id === "headphones") return;
      if (knobSlot.has(id)) placeRef.current(id as KnobId, mixer.controls[id as KnobId]);
      else refresh();
    });
  }, [mixer, knobSlot]);

  // ── pointers ─────────────────────────────────────────────────────────────────────────────────────
  const cursor = (value: string) => {
    gl.domElement.style.cursor = value;
  };
  const drags = useRef(new Map<number, { spot: KnobSpot; y: number; from: number; fine: boolean }>());
  const turning = useRef(new Set<string>());

  const readout = (spot: KnobSpot, p: number) => {
    const name = /^ch\d\.volume$/.test(spot.id) ? `${spot.group} · VOLUME` : `${spot.group} · ${spot.label}`;
    const note = VISUAL_ONLY.has(spot.id) ? " (not in the sound yet)" : "";
    const reading = live.current.values ? `  ${knobReading(spot.id, p, live.current.config)}` : "";
    live.current.onReadout?.(`${name}${reading}${note}`);
  };

  const knobHandlers = (spot: KnobSpot) => {
    const end = (e: ThreeEvent<PointerEvent>) => {
      const d = drags.current.get(e.pointerId);
      if (!d) return;
      drags.current.delete(e.pointerId);
      turning.current.delete(d.spot.id);
      if (!turning.current.size) live.current.onReadout?.(null);
    };
    return {
      onPointerDown: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        const m = live.current.mixer;
        if (!m || turning.current.has(spot.id)) return;
        capture(e);
        turning.current.add(spot.id);
        drags.current.set(e.pointerId, { spot, y: e.nativeEvent.clientY, from: m.controls[spot.id], fine: e.nativeEvent.shiftKey });
        readout(spot, m.controls[spot.id]);
      },
      onPointerMove: (e: ThreeEvent<PointerEvent>) => {
        const d = drags.current.get(e.pointerId);
        const m = live.current.mixer;
        if (!d || !m || d.spot !== spot) return;
        e.stopPropagation();
        const { clientY, shiftKey } = e.nativeEvent;
        if (shiftKey !== d.fine) {
          // re-anchor, so changing precision never jumps the knob
          d.fine = shiftKey;
          d.y = clientY;
          d.from = m.controls[spot.id];
        }
        const next = draggedKnob(d.from, d.y - clientY, d.fine);
        m.set(spot.id, next);
        readout(spot, next);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
      onDoubleClick: (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        const m = live.current.mixer;
        // a double-click must never silence a channel
        if (!m || /^ch\d\.volume$/.test(spot.id)) return;
        m.set(spot.id, DEFAULTS[spot.id]);
        readout(spot, DEFAULTS[spot.id]);
        if (!turning.current.size) setTimeout(() => !turning.current.size && live.current.onReadout?.(null), 900);
      },
      onWheel: (e: ThreeEvent<WheelEvent>) => {
        e.stopPropagation();
        const m = live.current.mixer;
        if (!m || e.nativeEvent.deltaY === 0) return;
        const next = steppedKnob(m.controls[spot.id], e.nativeEvent.deltaY < 0 ? 1 : -1, e.nativeEvent.shiftKey);
        m.set(spot.id, next);
        readout(spot, next);
        if (!turning.current.size) setTimeout(() => !turning.current.size && live.current.onReadout?.(null), 900);
      },
      onPointerOver: () => cursor("ns-resize"),
      onPointerOut: () => cursor(""),
    };
  };

  // buttons latch: press to engage, press again to release; held down while the finger is on it
  const held = useRef(new Map<number, string>());
  const pressHandlers = (id: string, act: (e: ThreeEvent<PointerEvent>) => void) => {
    const end = (e: ThreeEvent<PointerEvent>) => {
      held.current.delete(e.pointerId);
    };
    return {
      onPointerDown: (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        if (!live.current.mixer || [...held.current.values()].includes(id)) return;
        capture(e);
        held.current.set(e.pointerId, id);
        act(e);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
      onPointerOver: () => cursor("pointer"),
      onPointerOut: () => cursor(""),
    };
  };

  const root = useRef<THREE.Group>(null);
  const flip = (s: SwitchSpot, e: ThreeEvent<PointerEvent>) => {
    const m = live.current.mixer;
    if (!m || !root.current) return;
    const local = root.current.worldToLocal(e.point.clone());
    const along = s.axis === "x" ? local.x - s.x : local.z - s.z;
    const at = Math.max(0, s.values.indexOf(m.controls[s.id] as never));
    // push it towards the side pressed, one position at a time
    const next = Math.min(s.values.length - 1, Math.max(0, at + (along > 0 ? 1 : -1)));
    if (next !== at) m.set(s.id, s.values[next] as never);
  };

  // ── the frame: meters, button travel, levers ────────────────────────────────────────────────────
  const caps = useRef<Record<string, THREE.Group | null>>({});
  const levers = useRef<Record<string, THREE.Group | null>>({});
  const lit = useRef<number[]>(COLUMNS.map(() => 0));

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const m = live.current.mixer;
    const c = m?.controls ?? initial;
    const down = new Set(held.current.values());
    for (const b of BUTTONS) {
      const cap = caps.current[b.id];
      if (!cap) continue;
      const target = down.has(b.id) ? -BUTTON.down - 0.5 : c[b.id] ? -BUTTON.down : 0;
      cap.position.y = approach(cap.position.y, target, 38, dt);
    }
    for (const s of SWITCHES) {
      const lever = levers.current[s.id];
      if (!lever) continue;
      const i = Math.max(0, s.values.indexOf(c[s.id] as never));
      const target = s.offsets[i];
      if (s.axis === "x") lever.position.x = approach(lever.position.x, target, 40, dt);
      else lever.position.z = approach(lever.position.z, target, 40, dt);
    }
    assets.mats.power.emissiveIntensity = m ? 2.2 : 0;

    const levels = m?.metersAt(frame.current.time) ?? null;
    const source = c.meter;
    const [l, r] = source === "house" ? [METER.houseL, METER.houseR] : source === "booth" ? [METER.boothL, METER.boothR] : [METER.mixL, METER.mixR];
    let changed = false;
    COLUMNS.forEach((col, ci) => {
      const db = !levels ? -Infinity : ci < 4 ? levels[METER.channel + ci] : levels[ci === 4 ? l : r];
      const count = ledsLit(db, col.scale);
      if (count === lit.current[ci]) return;
      lit.current[ci] = count;
      col.scale.forEach((step, i) => assets.leds.setColorAt(ci * LED.count + i, i < count ? tone(step) : LED_COLOR.off));
      changed = true;
    });
    if (changed && assets.leds.instanceColor) assets.leds.instanceColor.needsUpdate = true;
  });

  // ── the model ────────────────────────────────────────────────────────────────────────────────────
  const { mats, geo } = assets;
  const flat = { "rotation-x": -Math.PI / 2 } as const;
  const bodyH = WARM4.body - WARM4.panel.thickness;
  const cheekH = TOP + WARM4.cheek.over - 2;
  const cheekX = WARM4.panel.width / 2 + WARM4.cheek.width / 2;
  const faceplateMats = useMemo(() => [mats.body, mats.body, mats.panel, mats.body, mats.body, mats.body], [mats]);

  return (
    <group ref={root} name="mixer" scale={0.001}>
      {/* body: feet, chassis, faceplate, beech cheeks */}
      {[
        [-140, -165],
        [140, -165],
        [-140, 165],
        [140, 165],
      ].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, WARM4.feet / 2, z]} material={mats.rubber}>
          <cylinderGeometry args={[7, 7, WARM4.feet, 20]} />
        </mesh>
      ))}
      <mesh position={[0, WARM4.feet + bodyH / 2, 0]} material={mats.body} castShadow receiveShadow>
        <boxGeometry args={[WARM4.panel.width, bodyH, WARM4.depth]} />
      </mesh>
      <mesh name="faceplate" position={[0, TOP - WARM4.panel.thickness / 2, 0]} material={faceplateMats} receiveShadow>
        <boxGeometry args={[WARM4.panel.width, WARM4.panel.thickness, WARM4.depth]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} name={side < 0 ? "cheekLeft" : "cheekRight"} geometry={geo.cheek} material={mats.wood} position={[side * cheekX, 2 + cheekH / 2, 0]} castShadow receiveShadow />
      ))}
      {/* the rear's two ground posts, seen past the back edge */}
      {[-115, -26.5].map((x) => (
        <mesh key={x} position={[x, TOP - 9, -WARM4.depth / 2 - 5]} rotation-x={Math.PI / 2} material={mats.chrome} castShadow>
          <cylinderGeometry args={[4, 4, 10, 18]} />
        </mesh>
      ))}

      <primitive object={assets.screws} />
      <primitive object={assets.leds} />
      {SIZES.map((size) => (
        <primitive key={size} object={assets.knobs[size].mesh} />
      ))}

      {/* the knobs' nodes: each turns, carries its hit area, and the instanced knob follows it */}
      {KNOBS.map((k) => {
        const r = knobHitRadius(k);
        const h = KNOB[k.size].height;
        return (
          <group
            key={k.id}
            name={nodeName("knob", k.id)}
            position={[k.x, TOP, k.z]}
            ref={(g) => {
              if (g) knobNodes.current[k.id] = g;
            }}
          >
            <mesh position={[0, h / 2, 0]} material={HIT} {...knobHandlers(k)}>
              <cylinderGeometry args={[r, r, h + 6, 24]} />
            </mesh>
          </group>
        );
      })}

      {/* buttons: a black collar and a rubber cap that stays down, and lights, when engaged */}
      {BUTTONS.map((b) => (
        <group key={b.id} name={nodeName("button", b.id)} position={[b.x, TOP, b.z]}>
          <mesh geometry={geo.collar} material={mats.black} position={[0, 0.6, 0]} receiveShadow />
          <group
            name="cap"
            ref={(g) => {
              caps.current[b.id] = g;
            }}
          >
            <mesh geometry={geo.cap} material={controls[b.id] ? mats.capOn : mats.capOff} castShadow />
          </group>
          <mesh position={[0, 4, 0]} material={HIT} {...pressHandlers(b.id, () => live.current.mixer?.set(b.id, !live.current.mixer.controls[b.id]))}>
            <cylinderGeometry args={[BUTTON.collar / 2 + 1.2, BUTTON.collar / 2 + 1.2, 10, 20]} />
          </mesh>
        </group>
      ))}

      {/* lever switches: a dark slot and a lever that slides to the position chosen */}
      {SWITCHES.map((s) => {
        const [along, across] = s.slot;
        const w = s.axis === "x" ? along : across;
        const d = s.axis === "x" ? across : along;
        const small = s.axis === "z";
        return (
          <group key={s.id} name={nodeName("switch", s.id)} position={[s.x, TOP, s.z]}>
            <mesh position={[0, 0.15, 0]} material={mats.dark}>
              <boxGeometry args={[w, 0.3, d]} />
            </mesh>
            <group
              name="lever"
              ref={(g) => {
                levers.current[s.id] = g;
              }}
            >
              <mesh position={[0, small ? 1.4 : 1.9, 0]} material={small ? mats.leverDark : mats.lever} castShadow>
                <cylinderGeometry args={small ? [1.2, 1.4, 2.8, 16] : [2.3, 2.5, 3.8, 24]} />
              </mesh>
            </group>
            <mesh position={[0, 3, 0]} material={HIT} {...pressHandlers(s.id, (e) => flip(s, e))}>
              <boxGeometry args={[w + 5, 8, d + 5]} />
            </mesh>
          </group>
        );
      })}

      {/* lights */}
      <mesh name="powerLed" position={[POWER_LED.x, TOP + 0.4, POWER_LED.z]} material={mats.power}>
        <cylinderGeometry args={[1.5, 1.5, 0.8, 18]} />
      </mesh>
      {SUB_LEDS.map((led) => (
        <mesh key={led.tone} position={[led.x, TOP + 0.3, led.z]} material={mats.subLed}>
          <cylinderGeometry args={[1.3, 1.3, 0.6, 16]} />
        </mesh>
      ))}

      {/* sockets */}
      <group position={[JACKS.phonesMini.x, TOP, JACKS.phonesMini.z]}>
        <mesh position={[0, 0.5, 0]} material={mats.chrome}>
          <cylinderGeometry args={[3.1, 3.1, 1, 24]} />
        </mesh>
        <mesh position={[0, 1.02, 0]} {...flat} material={mats.dark}>
          <circleGeometry args={[1.7, 20]} />
        </mesh>
      </group>
      <group position={[JACKS.phones.x, TOP, JACKS.phones.z]}>
        <mesh position={[0, 1.1, 0]} material={mats.chrome} castShadow>
          <cylinderGeometry args={[7.4, 7.4, 2.2, 6]} />
        </mesh>
        <mesh position={[0, 2.25, 0]} material={mats.chrome}>
          <cylinderGeometry args={[5, 5.4, 0.2, 28]} />
        </mesh>
        <mesh position={[0, 2.37, 0]} {...flat} material={mats.dark}>
          <circleGeometry args={[3.3, 24]} />
        </mesh>
      </group>
      <group position={[JACKS.mic.x, TOP, JACKS.mic.z]}>
        <mesh position={[0, 0.6, 0]} material={mats.black}>
          <cylinderGeometry args={[10.4, 10.4, 1.2, 36]} />
        </mesh>
        <mesh position={[0, 1.22, 0]} {...flat} material={mats.dark}>
          <circleGeometry args={[8.6, 36]} />
        </mesh>
        <mesh position={[0, 1.3, 0]} material={mats.black}>
          <cylinderGeometry args={[4.6, 4.6, 0.3, 24]} />
        </mesh>
        <mesh position={[0, 1.47, 0]} {...flat} material={mats.dark}>
          <circleGeometry args={[3.2, 20]} />
        </mesh>
      </group>
      {[
        [JACKS.recL, mats.insulatorL],
        [JACKS.recR, mats.insulatorR],
      ].map(([at, insulator], i) => {
        const p = at as { x: number; z: number };
        return (
          <group key={i} position={[p.x, TOP, p.z]}>
            <mesh position={[0, 1.6, 0]} material={mats.chrome} castShadow>
              <cylinderGeometry args={[4.2, 4.2, 3.2, 28]} />
            </mesh>
            <mesh position={[0, 3.25, 0]} material={insulator as THREE.Material}>
              <cylinderGeometry args={[3, 3, 0.2, 24]} />
            </mesh>
            <mesh position={[0, 3.37, 0]} {...flat} material={mats.dark}>
              <circleGeometry args={[1.1, 12]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
