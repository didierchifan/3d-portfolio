"use client";

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { CameraControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import gsap from "gsap";
import TravelReady from "../components/time-travel/TravelReady";
import { whenArrived } from "../components/time-travel/ready";
import { APOTHEM, BALL_R, CIRCUM, DROP, Game, MODES, NET_TOP, SEATS, TABLE_Y, positionAt, seeded } from "./game";
import { tock } from "./sound";
import { VARIANTS } from "./variants";

const MODEL = "/pingpong/ping-pong-6.glb";
/** The model's triangle under each seat, clockwise from the top. */
const FACE_NODES = ["face2", "face3", "face4", "face5", "face6", "face1"];
const NET_NODES = ["net1", "net2", "net3", "net4", "net5", "net6"];
/** The middle of the 1 cm triangles: they flip about their own altitude, at this height. */
const PIVOT_Y = 0.765;
/** How high a triangle rises to turn over without touching the frame under it. */
const LIFT = 0.8;

/** Seconds of play before the tour moves on to the next mode. */
export const CYCLE = 12;

/** The camera, as an architect would draw the table: an axonometric, or the plan of the diagrams. */
export const VIEWS = {
  axo: { azimuth: -0.55, polar: 1.03 },
  plan: { azimuth: 0, polar: 0.0001 },
};
const TARGET = new THREE.Vector3(0, 0.5, 0);

/** A blade a third larger than a real one, so it reads at this distance. */
const BLADE = { rx: 0.1, ry: 0.105, t: 0.012 };
const ROLL = 0.42;
/** A stroke: back, through the ball, and over. Seconds before and after contact. */
const SWING_IN = 0.3;
const SWING_OUT = 0.22;
const SWING_BLEND = 0.14;

const TRAIL_POINTS = 48;
const RIPPLES = 8;
const BALL_SLOTS = 6;

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const easeOut = (x) => 1 - (1 - clamp01(x)) ** 3;

const swingAlong = (tau) => {
  if (tau <= -SWING_IN) return -0.17;
  if (tau < 0) return -0.17 * Math.sin((Math.PI / 2) * (-tau / SWING_IN));
  if (tau < SWING_OUT) return 0.13 * Math.sin((Math.PI / 2) * (tau / SWING_OUT));
  return 0.13;
};
// Low to high: a topspin stroke.
const swingLift = (tau) => {
  if (tau <= -SWING_IN) return -0.05;
  if (tau < 0) return -0.05 * Math.sin((Math.PI / 2) * (-tau / SWING_IN));
  if (tau < SWING_OUT) return 0.07 * Math.sin((Math.PI / 2) * (tau / SWING_OUT));
  return 0.07;
};

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _n = new THREE.Vector3();
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

/** A blade facing `normal`, its handle hanging below it, rolled into a grip and closed by `pitch`. */
function orient(normal, pitch, out) {
  _z.copy(normal).normalize();
  _x.crossVectors(UP, _z);
  if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
  _x.normalize();
  _y.crossVectors(_z, _x);
  _m.makeBasis(_x, _y, _z);
  out.setFromRotationMatrix(_m);
  out.multiply(_q.setFromAxisAngle(Z_AXIS, ROLL));
  if (pitch) out.multiply(_q.setFromAxisAngle(X_AXIS, pitch));
  return out;
}

/** A contact from the game, as the paddle needs it: the blade's normal, its center, the stroke's line. */
function prepare(c, out) {
  out.t = c.t;
  out.n.set(c.vout[0] - c.vin[0], c.vout[1] - c.vin[1], c.vout[2] - c.vin[2]).normalize();
  out.center.set(c.p[0], c.p[1], c.p[2]).addScaledVector(out.n, -(BALL_R + BLADE.t / 2));
  out.dir.set(c.vout[0], 0, c.vout[2]).normalize();
  return out;
}
const contactSlot = () => ({ t: -Infinity, n: new THREE.Vector3(), center: new THREE.Vector3(), dir: new THREE.Vector3() });

function swingPose(c, tau, pos, quat) {
  const along = swingAlong(tau);
  pos.copy(c.center).addScaledVector(c.dir, along).addScaledVector(UP, swingLift(tau));
  // The wrist turns through the stroke and closes the face over the ball.
  _n.copy(c.n).applyAxisAngle(UP, along * 2);
  orient(_n, Math.max(0, along) * 1.6, quat);
}

/** Waiting: beside its edge, bobbing a little, its face following the nearest ball. */
function restPose(k, t, ball, pos, quat) {
  const s = SEATS[k];
  let side = 0;
  let turn = 0;
  if (ball) {
    side = Math.max(-0.2, Math.min(0.2, (ball.x * s.tx + ball.z * s.tz) * 0.3));
    const along = ball.x * s.tx + ball.z * s.tz - side;
    const toward = APOTHEM + 0.3 - (ball.x * s.nx + ball.z * s.nz);
    turn = Math.max(-0.4, Math.min(0.4, Math.atan2(along, Math.max(0.2, toward))));
  }
  const r = APOTHEM + 0.3;
  pos.set(s.nx * r + s.tx * side, TABLE_Y + 0.2 + Math.sin(t * 1.7 + k * 1.3) * 0.012, s.nz * r + s.tz * side);
  _n.set(-s.nx, 0.35, -s.nz).applyAxisAngle(UP, -turn);
  orient(_n, 0, quat);
}

/** The palette, resolved to colors: each net side follows the triangle it faces, or the net color. */
function resolve(v) {
  const c = (hex) => new THREE.Color(hex ?? "#000000");
  return {
    faces: v.faces.map(c),
    sides: v.faces.map((f) => c(v.netSides === "face" ? f : v.net)),
    netTop: c(v.netTop),
    post: c(v.post),
    frame: c(v.frame),
    blade: c(v.blade),
    bladeBack: c(v.bladeBack),
    bladeEdge: c(v.bladeEdge),
    handle: c(v.handle),
    ball: c(v.ball),
    trail: c(v.trail),
  };
}
const PALETTES = Object.fromEntries(Object.entries(VARIANTS).map(([id, v]) => [id, resolve(v)]));
const MIXED_KEYS = ["netTop", "post", "frame", "blade", "bladeBack", "bladeEdge", "handle", "ball", "trail"];

/** The points that have to fit on screen: the table, the paddles around it, a lob over it. */
const FIT_POINTS = (() => {
  const pts = [];
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    for (const y of [0, TABLE_Y]) pts.push(new THREE.Vector3(1.5 * Math.cos(a), y, 1.5 * Math.sin(a)));
  }
  for (const s of SEATS) {
    const r = APOTHEM + 0.5;
    for (const y of [0, TABLE_Y + 0.36]) pts.push(new THREE.Vector3(s.nx * r, y, s.nz * r));
  }
  pts.push(new THREE.Vector3(0, 1.35, 0));
  return pts;
})();

/** The zoom that fits the table into a w × h box seen from a view, and the middle of what it fits. */
function frame({ azimuth, polar }, w, h) {
  const e = new THREE.Vector3(Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth));
  const f = e.clone().negate();
  const right = new THREE.Vector3().crossVectors(f, UP).normalize();
  const up = new THREE.Vector3().crossVectors(right, f);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of FIT_POINTS) {
    _v.subVectors(p, TARGET);
    const x = _v.dot(right);
    const y = _v.dot(up);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { zoom: Math.min(w / (maxX - minX), h / (maxY - minY)), cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, eye: e };
}

/**
 * The camera: drag to turn the table, no zoom. A view preset turns it to the axonometric or the plan and
 * frames the table inside the stage, the part of the screen the interface leaves free.
 */
function Rig({ view, stage, instant }) {
  const ctl = useRef(null);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const shift = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const sizeRef = useRef(size);
  sizeRef.current = size;

  // Frames the current preset in the stage. A resize reframes without turning the table back.
  const fit = useCallback(
    (animate) => {
      const c = ctl.current;
      if (!c) return;
      const { width, height } = sizeRef.current;
      const canvas = gl.domElement.getBoundingClientRect();
      const box = stage.current?.getBoundingClientRect();
      const rect = box && box.width > 0 && box.height > 0 ? box : canvas;
      const { zoom, cx, cy } = frame(VIEWS[viewRef.current.name], rect.width, rect.height);
      const s = shift.current;
      s.tx = rect.left - canvas.left + rect.width / 2 - width / 2 - cx * zoom;
      s.ty = rect.top - canvas.top + rect.height / 2 - height / 2 + cy * zoom;
      if (!animate) {
        s.x = s.tx;
        s.y = s.ty;
      }
      c.zoomTo(zoom * 0.88, animate);
    },
    [gl, stage],
  );

  // Turn: only the left button and one finger. No wheel, no pan.
  useEffect(() => {
    const c = ctl.current;
    const A = c.constructor.ACTION;
    c.mouseButtons.left = A.ROTATE;
    c.mouseButtons.middle = A.NONE;
    c.mouseButtons.right = A.NONE;
    c.mouseButtons.wheel = A.NONE;
    c.touches.one = A.TOUCH_ROTATE;
    c.touches.two = A.NONE;
    c.touches.three = A.NONE;
    const { eye } = frame(VIEWS[viewRef.current.name], 1, 1);
    c.setLookAt(TARGET.x + eye.x * 12, TARGET.y + eye.y * 12, TARGET.z + eye.z * 12, TARGET.x, TARGET.y, TARGET.z, false);
  }, []);

  // A preset pressed turns the table to it; the first one is simply where the camera starts.
  const settled = useRef(false);
  useEffect(() => {
    const c = ctl.current;
    const preset = VIEWS[view.name];
    const animate = settled.current && !instant;
    settled.current = true;
    c.rotateTo(preset.azimuth, preset.polar, animate);
    fit(animate);
  }, [view, instant, fit]);

  useEffect(() => fit(false), [size.width, size.height, fit]);

  useFrame((_, dt) => {
    const s = shift.current;
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 7);
    s.x += (s.tx - s.x) * k;
    s.y += (s.ty - s.y) * k;
    const v = camera.view;
    if (!v || Math.abs(v.offsetX + s.x) > 0.01 || Math.abs(v.offsetY + s.y) > 0.01 || v.fullWidth !== size.width || v.fullHeight !== size.height) {
      camera.setViewOffset(size.width, size.height, -s.x, -s.y, size.width, size.height);
      camera.updateProjectionMatrix();
    }
  });

  return <CameraControls ref={ctl} makeDefault minPolarAngle={0} maxPolarAngle={1.2} smoothTime={0.4} draggingSmoothTime={0.08} />;
}

/** Each net vertex's side: the seat whose triangle it faces, or -1 for its top and ends. */
function netSides(geometry) {
  geometry.computeBoundingBox();
  const mid = geometry.boundingBox.getCenter(new THREE.Vector3());
  const angle = Math.atan2(mid.x, -mid.z);
  // A net runs between two seats, 30° either side of it.
  const a = (((Math.floor(angle / (Math.PI / 3)) % 6) + 6) % 6);
  const b = (a + 1) % 6;
  const normals = geometry.attributes.normal;
  const sides = new Int8Array(normals.count);
  for (let i = 0; i < normals.count; i++) {
    const nx = normals.getX(i);
    const ny = normals.getY(i);
    const nz = normals.getZ(i);
    const da = nx * SEATS[a].nx + nz * SEATS[a].nz;
    const db = nx * SEATS[b].nx + nz * SEATS[b].nz;
    if (Math.abs(ny) > 0.7 || (da > 0.6 && db > 0.6) || (da < -0.6 && db < -0.6)) sides[i] = -1;
    else sides[i] = da > db ? a : b;
  }
  return sides;
}

/** Everything in the scene. Runs the game and draws it, one frame at a time. */
function World({ mode, variant, view, paused, sound, reduced, stage, progress, hits, onAdvance }) {
  const { nodes } = useGLTF(MODEL);
  const camera = useThree((s) => s.camera);

  // ---------- Materials and geometry ----------

  const mats = useMemo(() => {
    const lambert = (extra) => new THREE.MeshLambertMaterial(extra);
    return {
      faces: SEATS.map(() => lambert()),
      lines: lambert({ color: "#fbfaf7" }),
      nets: lambert({ vertexColors: true }),
      netCap: lambert(),
      post: lambert(),
      frame: new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 }),
      blade: lambert(),
      bladeBack: lambert(),
      bladeEdge: lambert(),
      handle: lambert(),
      ball: new THREE.MeshStandardMaterial({ roughness: 0.4 }),
    };
  }, []);

  const geo = useMemo(() => {
    const blade = new THREE.CylinderGeometry(1, 1, BLADE.t, 48, 1);
    blade.rotateX(Math.PI / 2);
    blade.scale(BLADE.rx, BLADE.ry, 1);
    const handle = new THREE.BoxGeometry(0.028, 0.11, 0.022);
    handle.translate(0, -(BLADE.ry + 0.05), 0);
    const nets = NET_NODES.map((name) => {
      const g = nodes[name].geometry.clone();
      const sides = netSides(g);
      g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(sides.length * 3), 3));
      // A 2 mm net vanishes seen from straight above. A cap along its top draws it in plan, as the
      // project's diagrams do.
      g.computeBoundingBox();
      const mid = g.boundingBox.getCenter(new THREE.Vector3());
      const dir = new THREE.Vector3(mid.x, 0, mid.z).normalize();
      const from = 0.088;
      const to = CIRCUM - 0.001;
      return {
        geometry: g,
        sides,
        cap: {
          position: [dir.x * ((from + to) / 2), NET_TOP + 0.002, dir.z * ((from + to) / 2)],
          rotation: Math.atan2(-dir.z, dir.x),
          length: to - from,
        },
      };
    });
    return {
      blade,
      handle,
      nets,
      line: new THREE.BoxGeometry(1.44, 0.002, 0.02),
      cap: new THREE.BoxGeometry(1, 0.004, 0.024),
      ball: new THREE.SphereGeometry(BALL_R, 24, 16),
      ripple: new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2),
    };
  }, [nodes]);

  // The white lines belong to the PP+6 side of each triangle: on top if that is the side showing.
  const linesUp = useRef(variant === "original" ? 1 : -1).current;

  const live = useMemo(() => {
    const p = PALETTES[variant];
    return { ...Object.fromEntries(MIXED_KEYS.map((k) => [k, p[k].clone()])), sides: p.sides.map((c) => c.clone()) };
    // The live palette starts as the first variant; later ones arrive by flipping.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const paint = useCallback(() => {
    mats.post.color.copy(live.post);
    mats.netCap.color.copy(live.netTop);
    mats.frame.color.copy(live.frame);
    mats.blade.color.copy(live.blade);
    mats.bladeBack.color.copy(live.bladeBack);
    mats.bladeEdge.color.copy(live.bladeEdge);
    mats.handle.color.copy(live.handle);
    mats.ball.color.copy(live.ball);
    for (const { geometry, sides } of geo.nets) {
      const colors = geometry.attributes.color;
      for (let i = 0; i < sides.length; i++) {
        const c = sides[i] < 0 ? live.netTop : live.sides[sides[i]];
        colors.setXYZ(i, c.r, c.g, c.b);
      }
      colors.needsUpdate = true;
    }
  }, [mats, geo, live]);

  // ---------- Pools: balls with their trails, bounce ripples ----------

  const pools = useMemo(() => {
    const trail = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3));
      g.setDrawRange(0, 0);
      const line = new THREE.Line(g, new THREE.LineDashedMaterial({ dashSize: 0.035, gapSize: 0.028, transparent: true, opacity: 0, depthWrite: false }));
      line.frustumCulled = false;
      line.renderOrder = 2;
      line.userData = { shot: null, samples: new Float32Array(TRAIL_POINTS * 3), drawn: -1 };
      return line;
    };
    const slots = Array.from({ length: BALL_SLOTS }, () => {
      const mesh = new THREE.Mesh(geo.ball, mats.ball);
      mesh.castShadow = true;
      mesh.visible = false;
      return { ball: null, mesh, trails: [trail(), trail()], turn: 0 };
    });
    const ripples = Array.from({ length: RIPPLES }, () => {
      const mesh = new THREE.Mesh(geo.ripple, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      mesh.visible = false;
      mesh.renderOrder = 1;
      mesh.userData.born = -Infinity;
      return mesh;
    });
    return { slots, ripples, next: 0 };
  }, [geo, mats]);

  // ---------- Parts, state ----------

  const structure = useRef(null);
  const faces = useRef([]);
  const nets = useRef(null);
  const paddles = useRef([]);

  const game = useMemo(() => new Game(seeded((Math.random() * 2 ** 31) | 0)), []);
  const state = useRef(null);
  if (!state.current) {
    state.current = {
      sim: 0,
      phase: "intro",
      shown: variant,
      paddlesOn: false,
      cycle: 0,
      faceAngles: [0, 0, 0, 0, 0, 0],
      paddles: SEATS.map((s, k) => {
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        restPose(k, 0, null, pos, quat);
        return { presence: 0, pos, quat, pending: contactSlot(), last: contactSlot(), hasPending: false };
      }),
    };
  }
  const props = useRef({});
  props.current = { mode, variant, paused, sound, onAdvance };

  // ---------- Choreography: the table assembles, then flips to change color ----------

  const play = useCallback(() => {
    const st = state.current;
    st.phase = "play";
    st.cycle = 0;
    game.start(MODES[props.current.mode], st.sim, 0.35);
  }, [game]);

  const flipTo = useCallback(
    function flip(id) {
      const st = state.current;
      if (st.shown === id) return;
      const from = PALETTES[st.shown];
      const to = PALETTES[id];
      st.shown = id;
      st.phase = "flip";
      game.stop(st.sim);
      const mixed = { k: 0 };
      const blend = () => {
        for (const key of MIXED_KEYS) live[key].lerpColors(from[key], to[key], mixed.k);
        live.sides.forEach((c, i) => c.lerpColors(from.sides[i], to.sides[i], mixed.k));
        paint();
      };
      const done = () => {
        const wanted = props.current.variant;
        if (wanted !== st.shown) flip(wanted);
        else play();
      };

      if (reduced) {
        // Turned over at once: the other side's color, and the white lines go under or come up.
        mixed.k = 1;
        blend();
        faces.current.forEach((g, k) => {
          st.faceAngles[k] += Math.PI;
          g.quaternion.setFromAxisAngle(_v.set(SEATS[k].nx, 0, SEATS[k].nz), st.faceAngles[k]);
          mats.faces[k].color.copy(to.faces[k]);
        });
        done();
        return;
      }

      const tl = gsap.timeline({ onComplete: done });
      tl.to(mixed, { k: 1, duration: 1.1, ease: "power1.inOut", onUpdate: blend }, 0.15);
      faces.current.forEach((g, k) => {
        const s = SEATS[k];
        const axis = new THREE.Vector3(s.nx, 0, s.nz);
        const turn = { a: st.faceAngles[k] };
        const half = turn.a + Math.PI / 2;
        let swapped = false;
        const at = k * 0.08;
        tl.to(g.position, { y: PIVOT_Y + LIFT, duration: 0.32, ease: "power2.out" }, at)
          .to(
            turn,
            {
              a: turn.a + Math.PI,
              duration: 0.46,
              ease: "power2.inOut",
              onUpdate: () => {
                st.faceAngles[k] = turn.a;
                g.quaternion.setFromAxisAngle(axis, turn.a);
                // Edge-on, the other side of the triangle comes round.
                if (!swapped && turn.a >= half) {
                  swapped = true;
                  mats.faces[k].color.copy(to.faces[k]);
                }
              },
            },
            at + 0.16,
          )
          .to(g.position, { y: PIVOT_Y, duration: 0.36, ease: "power2.in" }, at + 0.6)
          .call(() => props.current.sound && tock("table", s.nx * 0.6, 0.7), null, at + 0.96)
          .to(g.position, { y: PIVOT_Y + 0.025, duration: 0.09, ease: "power1.out" }, at + 0.96)
          .to(g.position, { y: PIVOT_Y, duration: 0.11, ease: "power1.in" }, at + 1.05);
      });
    },
    [game, live, mats, paint, play, reduced],
  );

  // The table starts apart, as in the project's exploded axonometric, before the first frame draws.
  useLayoutEffect(() => {
    const p = PALETTES[state.current.shown];
    mats.faces.forEach((m, k) => m.color.copy(p.faces[k]));
    paint();
    if (reduced) {
      state.current.paddlesOn = true;
      return;
    }
    structure.current.scale.y = 0.0001;
    faces.current.forEach((g, k) => {
      const s = SEATS[k];
      g.position.set(s.nx * 0.5, PIVOT_Y + 1.1 + k * 0.05, s.nz * 0.5);
    });
    nets.current.position.y = 1.5;
  }, [mats, paint, reduced]);

  // It assembles once the visitor can see it: after a trip's intro, or at once on a direct visit.
  useEffect(() => {
    if (reduced) {
      play();
      return;
    }
    let tl = null;
    // `seen`: the visitor has just seen it assembled (the homepage's Mac dived into it): it's at rest
    const cancel = whenArrived(({ seen }) => {
      tl = gsap.timeline({
        onComplete: () => {
          if (props.current.variant !== state.current.shown) flipTo(props.current.variant);
          else play();
        },
      });
      tl.to(structure.current.scale, { y: 1, duration: 0.7, ease: "power3.out" }, 0);
      faces.current.forEach((g, k) => {
        tl.to(g.position, { x: 0, y: PIVOT_Y, z: 0, duration: 0.75, ease: "power3.out" }, 0.18 + k * 0.06);
      });
      tl.to(nets.current.position, { y: 0, duration: 0.6, ease: "power3.out" }, 0.72);
      tl.call(() => (state.current.paddlesOn = true), null, 0.95);
      if (seen) tl.progress(1);
    });
    return () => {
      cancel();
      tl?.kill();
    };
  }, [flipTo, play, reduced]);

  useEffect(() => {
    if (state.current.phase === "play") flipTo(variant);
  }, [variant, flipTo]);

  useEffect(() => {
    const st = state.current;
    st.cycle = 0;
    if (hits.current) hits.current.textContent = "";
    if (st.phase === "play") game.start(MODES[mode], st.sim, 0.5);
  }, [mode, game, hits]);

  // ---------- The frame ----------

  const ballPos = useMemo(() => Array.from({ length: BALL_SLOTS }, () => new THREE.Vector3()), []);
  const point = useMemo(() => [0, 0, 0], []);
  const target = useMemo(() => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), epos: new THREE.Vector3(), equat: new THREE.Quaternion() }), []);
  const pan = (p) => _v.set(p[0], p[1], p[2]).project(camera).x * 0.8;

  useFrame((_, delta) => {
    const st = state.current;
    const pr = props.current;
    const dt = pr.paused ? 0 : Math.min(delta, 1 / 20);
    st.sim += dt;
    const now = st.sim;
    const m = MODES[pr.mode];

    // The tour: always on, it carries on from whichever mode was picked.
    if (st.phase === "play" && dt > 0) {
      st.cycle += dt;
      if (st.cycle >= CYCLE) {
        st.cycle = 0;
        pr.onAdvance();
      }
    }
    if (progress.current) progress.current.style.transform = `scaleX(${st.phase === "play" ? Math.min(1, st.cycle / CYCLE) : 0})`;

    // The game, and what it did since the last frame.
    const events = dt > 0 ? game.update(now) : [];
    const { slots, ripples } = pools;
    const slotOf = (ball) => {
      let slot = slots.find((s) => s.ball === ball);
      if (!slot) {
        slot = slots.find((s) => !s.ball);
        if (slot) slot.ball = ball;
      }
      return slot;
    };
    for (const e of events) {
      if (e.type === "hit") {
        prepare(e, st.paddles[e.seat].last);
        if (hits.current) hits.current.textContent = `${game.hits} ${game.hits === 1 ? "hit" : "hits"}`;
        if (pr.sound) tock("paddle", pan(e.p), Math.min(1, 0.45 + Math.hypot(...e.vout) / 12));
      } else if (e.type === "bounce") {
        const r = ripples[pools.next++ % RIPPLES];
        r.position.set(e.p[0], TABLE_Y + 0.003, e.p[2]);
        r.userData.born = now;
        if (pr.sound) tock("table", pan(e.p), Math.min(1, 0.35 + Math.abs(e.v[1]) / 4));
      } else if (e.type === "shot") {
        const slot = slotOf(e.ball);
        if (!slot) continue;
        slot.turn ^= 1;
        const line = slot.trails[slot.turn];
        const u = line.userData;
        u.shot = e.shot;
        u.drawn = -1;
        for (let i = 0; i < TRAIL_POINTS; i++) {
          positionAt(e.shot, e.shot.t0 + ((e.shot.th - e.shot.t0) * i) / (TRAIL_POINTS - 1), point);
          u.samples.set(point, i * 3);
        }
      }
    }

    // Balls: a slot each while they are in the game.
    for (const slot of slots) if (slot.ball && !game.balls.includes(slot.ball)) slot.ball = null;
    for (const b of game.balls) slotOf(b);
    const inPlay = [];
    slots.forEach((slot, i) => {
      const b = slot.ball;
      slot.mesh.visible = !!b;
      if (!b) return;
      positionAt(b.shot, now, point);
      ballPos[i].fromArray(point);
      slot.mesh.position.copy(ballPos[i]);
      const grow = easeOut((now - b.born) / 0.12);
      const shrink = b.dying != null ? 1 - clamp01((now - b.dying) / DROP) : 1;
      slot.mesh.scale.setScalar(Math.max(0.001, grow * shrink));
      if (b.dying == null) inPlay.push(ballPos[i]);
    });

    // Trails: drawn behind the ball as it flies, then faded.
    for (const slot of slots) {
      for (const line of slot.trails) {
        const u = line.userData;
        if (!u.shot) continue;
        const s = u.shot;
        const span = s.th - s.t0;
        const f = clamp01((now - s.t0) / span);
        const done = now - s.th;
        const dying = slot.ball && slot.ball.dying != null && slot.trails[slot.turn] === line ? now - slot.ball.dying : -1;
        let opacity = done < 0 ? 0.85 : 0.85 * (1 - clamp01(done / 0.55));
        if (dying >= 0) opacity = Math.min(opacity, 0.85 * (1 - clamp01(dying / DROP)));
        line.material.opacity = opacity;
        line.material.color.copy(live.trail);
        line.visible = opacity > 0.01;
        if (!line.visible) {
          u.shot = null;
          continue;
        }
        const pos = line.geometry.attributes.position;
        const head = Math.min(TRAIL_POINTS - 1, Math.floor(f * (TRAIL_POINTS - 1)) + 1);
        if (head !== u.drawn || done < 0) {
          for (let i = Math.max(0, u.drawn - 1); i < head; i++) pos.setXYZ(i, u.samples[i * 3], u.samples[i * 3 + 1], u.samples[i * 3 + 2]);
          if (done < 0) {
            positionAt(s, now, point);
            pos.setXYZ(head, point[0], point[1], point[2]);
          } else {
            pos.setXYZ(head, u.samples[head * 3], u.samples[head * 3 + 1], u.samples[head * 3 + 2]);
          }
          pos.needsUpdate = true;
          line.geometry.setDrawRange(0, head + 1);
          line.computeLineDistances();
          u.drawn = head;
        }
      }
    }

    // Ripples where the ball lands.
    for (const r of ripples) {
      const age = now - r.userData.born;
      r.visible = age >= 0 && age < 0.5;
      if (!r.visible) continue;
      r.scale.setScalar(0.03 + easeOut(age / 0.5) * 0.07);
      r.material.opacity = 0.75 * (1 - age / 0.5);
      r.material.color.copy(live.trail);
    }

    // Paddles: rest, wind up, swing through the ball, follow through.
    const follow = 1 - Math.exp(-dt * 11);
    st.paddles.forEach((pd, k) => {
      const g = paddles.current[k];
      // Paddles come and go on the clock, not the game's: a paused game still shows its players.
      const on = st.paddlesOn && m.seats.includes(k) ? 1 : 0;
      pd.presence = reduced ? on : pd.presence + (on - pd.presence) * (1 - Math.exp(-Math.min(delta, 0.1) * 6));
      const contact = st.phase === "play" ? game.contactFor(k) : null;
      if (contact && contact.t !== pd.pending.t) prepare(contact, pd.pending);
      pd.hasPending = !!contact;

      // The ball it watches: the one closest to its edge.
      let ball = null;
      let best = -Infinity;
      for (const p of inPlay) {
        const d = p.x * SEATS[k].nx + p.z * SEATS[k].nz;
        if (d > best) {
          best = d;
          ball = p;
        }
      }
      if (pd.hasPending && pd.pending.t - now < 0.9) swingPose(pd.pending, -SWING_IN, target.pos, target.quat);
      else restPose(k, now, ball, target.pos, target.quat);
      pd.pos.lerp(target.pos, follow);
      pd.quat.slerp(target.quat, follow);

      const exact = now - pd.last.t < SWING_OUT + SWING_BLEND ? pd.last : pd.hasPending && pd.pending.t - now < SWING_IN + SWING_BLEND ? pd.pending : null;
      if (exact) {
        const tau = now - exact.t;
        const w = tau < -SWING_IN ? smooth((tau + SWING_IN + SWING_BLEND) / SWING_BLEND) : tau > SWING_OUT ? 1 - smooth((tau - SWING_OUT) / SWING_BLEND) : 1;
        swingPose(exact, tau, target.epos, target.equat);
        pd.pos.lerp(target.epos, w);
        pd.quat.slerp(target.equat, w);
      }

      const shown = easeOut(pd.presence);
      g.visible = pd.presence > 0.01;
      g.position.copy(pd.pos);
      g.position.y -= 0.25 * (1 - shown);
      g.quaternion.copy(pd.quat);
      g.scale.setScalar(Math.max(0.001, shown));
    });
  });

  return (
    <>
      <hemisphereLight args={["#ffffff", "#d6cec2", 2.4]} />
      <directionalLight
        position={[-3.4, 5.2, 2.6]}
        intensity={1.35}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-3.6}
        shadow-camera-right={3.6}
        shadow-camera-top={3.6}
        shadow-camera-bottom={-3.6}
        shadow-camera-near={1}
        shadow-camera-far={16}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />

      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <shadowMaterial color="#3a2f25" opacity={0.2} />
      </mesh>
      <mesh ref={structure} geometry={nodes.structure.geometry} material={mats.frame} castShadow receiveShadow />
      {SEATS.map((s, k) => (
        <group key={k} ref={(el) => (faces.current[k] = el)} position={[0, PIVOT_Y, 0]}>
          <mesh geometry={nodes[FACE_NODES[k]].geometry} material={mats.faces[k]} position-y={-PIVOT_Y} castShadow receiveShadow />
          <mesh
            geometry={geo.line}
            material={mats.lines}
            position={[s.nx * (APOTHEM - 0.016), 0.0058 * linesUp, s.nz * (APOTHEM - 0.016)]}
            rotation-y={Math.atan2(-s.tz, s.tx)}
            receiveShadow
          />
        </group>
      ))}
      <group ref={nets}>
        {geo.nets.map(({ geometry, cap }, i) => (
          <group key={i}>
            <mesh geometry={geometry} material={mats.nets} castShadow receiveShadow />
            <mesh geometry={geo.cap} material={mats.netCap} position={cap.position} rotation-y={cap.rotation} scale-x={cap.length} />
          </group>
        ))}
        <mesh geometry={nodes.center.geometry} material={mats.post} castShadow />
      </group>

      {SEATS.map((s, k) => (
        <group key={k} ref={(el) => (paddles.current[k] = el)} visible={false}>
          <mesh geometry={geo.blade} material={[mats.bladeEdge, mats.blade, mats.bladeBack]} castShadow />
          <mesh geometry={geo.handle} material={mats.handle} castShadow />
        </group>
      ))}

      {pools.slots.map((slot, i) => (
        <group key={i}>
          <primitive object={slot.mesh} />
          <primitive object={slot.trails[0]} />
          <primitive object={slot.trails[1]} />
        </group>
      ))}
      {pools.ripples.map((r, i) => (
        <primitive key={i} object={r} />
      ))}

      <Rig view={view} stage={stage} instant={reduced} />
    </>
  );
}

useGLTF.preload(MODEL);

export default function Scene(props) {
  return (
    <Canvas orthographic flat shadows dpr={[1, 2]} camera={{ position: [0, 8, 8], zoom: 120, near: 0.1, far: 60 }} gl={{ antialias: true }}>
      <Suspense fallback={null}>
        <World {...props} />
        {/* Tells a time travel waiting under its cover that the table has drawn. */}
        <TravelReady />
      </Suspense>
    </Canvas>
  );
}
