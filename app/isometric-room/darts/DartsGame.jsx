"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Html, Line } from "@react-three/drei";

import { BOARD, hitArea, scoreAt, targetOf } from "./board";
import { checkout } from "./checkout";
import { useLook } from "./look";
import { useDarts } from "./store";
import { dartsLeft } from "./x01";
import { playHit, playThrow, playWall } from "./sound";
import VectorBoard from "./VectorBoard";
import "./darts.css";

// THE HAND. The reticle drifts like a held-out arm. Pressing steadies it, holding
// too long tires it out again, so the throw is about timing as much as aim. How
// steady is a knob in the lab (look.hand); the timings are the rules. Board units
// (see board.js) and seconds.
const STEADY_IN = 0.75; // how long steadying takes
const STEADY_UNTIL = 1.5; // the hand stays steady until here...
const TIRE_OVER = 2.5; // ...then tires to twice its free sway over this long
const TOUCH_LIFT = 72; // px: on touch, aim above the finger so it doesn't hide the reticle
const READY_DELAY = 0.75; // input waits for the camera to arrive

// THE FLIGHT. The view is orthographic, which has no depth, so a dart flies through
// a pretend perspective: a thrower's eye EYE in front of the bull, the hand
// releasing below and to the right of it. Each frame the dart's point on that 3D
// arc is projected onto the board and drawn there, scaled by its distance.
const EYE = 2.9;
const HAND = new THREE.Vector3(0.2, -0.16, EYE - 0.75);
const FLIGHT = 0.3;
const LOFT = 0.07; // how far the arc rises above a straight line
const LENGTH = 0.158; // the dart, point to flights
const EMBED = 0.008; // how deep the point sinks into the board
const DROOP = 0.28; // stuck darts sit tail-up, more than they flew in
const PULL = 0.28; // taking one dart out of the board
const TURN_PAUSE = 1400; // ms the turn's callout shows before the darts come out

const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);

function handSway(hand, hold) {
  if (hold === null) return hand.free;
  if (hold < STEADY_IN) {
    const k = 1 - (1 - hold / STEADY_IN) ** 3;
    return THREE.MathUtils.lerp(hand.free, hand.steady, k);
  }
  if (hold < STEADY_UNTIL) return hand.steady;
  const tired = Math.min((hold - STEADY_UNTIL) / TIRE_OVER, 1);
  return THREE.MathUtils.lerp(hand.steady, hand.free * 2, tired);
}

// a slow figure-of-eight with a faster tremor on top, within [-1, 1]
function drift(t, out) {
  out.x = (Math.sin(t * 3.83 + 0.7) + 0.38 * Math.sin(t * 8.61 + 2.1)) / 1.38;
  out.y = (Math.sin(t * 5.21) + 0.38 * Math.sin(t * 10.7 + 0.4)) / 1.38;
}

function gaussian() {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

const toneOf = (hit) =>
  hit.value === 0
    ? "miss"
    : ["treble", "double", "bull", "bullseye"].includes(hit.ring)
      ? "special"
      : "plain";

// One dart, point at the origin, tail along +z: steel point, tungsten barrel with
// grip rings, black shaft, and flights in each player's colour.
function useDartModel(flightColors) {
  const parts = useMemo(() => {
    const along = (geometry, from, to) => {
      geometry.rotateX(-Math.PI / 2); // +y (the top) now faces the point
      geometry.translate(0, 0, (from + to) / 2);
      return geometry;
    };
    const steel = new THREE.MeshStandardMaterial({ color: "#d6dadf", metalness: 0.3, roughness: 0.3 });
    const tungsten = new THREE.MeshStandardMaterial({ color: "#8a9099", metalness: 0.35, roughness: 0.35 });
    const grip = new THREE.MeshStandardMaterial({ color: "#2c3035", roughness: 0.5 });
    const shaft = new THREE.MeshStandardMaterial({ color: "#151515", roughness: 0.45 });

    const wing = new THREE.Shape();
    wing.moveTo(0, 0);
    wing.lineTo(0.0165, 0.018);
    wing.lineTo(0.0175, 0.046);
    wing.lineTo(-0.0175, 0.046);
    wing.lineTo(-0.0165, 0.018);
    wing.closePath();
    const flightA = new THREE.ShapeGeometry(wing);
    flightA.rotateX(Math.PI / 2); // the shape's y runs along the dart
    flightA.translate(0, 0, 0.112);
    const flightB = flightA.clone().rotateZ(Math.PI / 2);

    const body = [
      [along(new THREE.ConeGeometry(0.0017, 0.034, 10), 0, 0.034), steel],
      [along(new THREE.CylinderGeometry(0.0036, 0.0044, 0.05, 18), 0.034, 0.084), tungsten],
      [along(new THREE.CylinderGeometry(0.0044, 0.002, 0.006, 18), 0.084, 0.09), tungsten],
      [along(new THREE.CylinderGeometry(0.0019, 0.0017, 0.04, 10), 0.09, 0.13), shaft],
    ];
    for (const z of [0.05, 0.058, 0.066, 0.074]) {
      const radius = 0.0036 + ((z - 0.034) / 0.05) * 0.0008 + 0.0003;
      body.push([along(new THREE.CylinderGeometry(radius, radius, 0.0016, 18), z - 0.0008, z + 0.0008), grip]);
    }
    return { body: body.map(([geometry, material]) => ({ geometry, material })), flights: [flightA, flightB] };
  }, []);

  const flights = useMemo(
    () => flightColors.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flightColors.join()]
  );

  useEffect(() => () => flights.forEach((material) => material.dispose()), [flights]);
  useEffect(
    () => () => {
      const materials = new Set();
      for (const part of parts.body) {
        part.geometry.dispose();
        materials.add(part.material);
      }
      parts.flights.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
    },
    [parts]
  );

  return { ...parts, flightMaterials: flights };
}

function Dart({ dart, model, view, onLand }) {
  const ref = useRef();
  const scratch = useMemo(
    () => ({
      p: new THREE.Vector3(),
      tip: new THREE.Vector3(),
      tail: new THREE.Vector3(),
      seen: new THREE.Vector3(),
      axis: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      spin: new THREE.Quaternion(),
    }),
    []
  );

  useFrame(({ clock }) => {
    const group = ref.current;
    if (!group) return;
    const t = clock.elapsedTime;
    const { p, tip, tail, seen, axis, q, spin } = scratch;
    const { right, up, back } = view.current;
    const k = THREE.MathUtils.clamp((t - dart.t0) / FLIGHT, 0, 1);

    // how it sits once in: tail back along the way it came, and a little higher
    if (!dart.rest) {
      tail.set(dart.x - HAND.x, dart.y - HAND.y - LOFT * 4, -HAND.z).normalize().negate();
      if (!dart.bounce) tail.y += DROOP;
      dart.tail = tail.clone().normalize();
      dart.rest = new THREE.Quaternion()
        .setFromUnitVectors(Z, dart.tail)
        .multiply(spin.setFromAxisAngle(Z, dart.roll + Math.PI * 3));
    }

    if (k < 1) {
      p.set(
        THREE.MathUtils.lerp(HAND.x, dart.x, k),
        THREE.MathUtils.lerp(HAND.y, dart.y, k) + LOFT * 4 * k * (1 - k),
        HAND.z * (1 - k)
      );
      const scale = EYE / (EYE - p.z);
      // drawn where the eye would see it, nudged towards the camera (which in an
      // orthographic view doesn't move it on screen) so it passes in front of the
      // darts already in the board
      group.position.set(p.x * scale, p.y * scale, 0).addScaledVector(back, 0.04 + 0.8 * (1 - k));
      group.scale.setScalar(scale);

      // The eye sees the dart from behind, its tail trailing back along the arc.
      // The mesh points so that, from the camera, its tail lands where the eye
      // sees the tail: the eye's view of point and tail, laid across the screen.
      tail
        .set(dart.x - HAND.x, dart.y - HAND.y + LOFT * 4 * (1 - 2 * k), -HAND.z)
        .normalize()
        .multiplyScalar(-LENGTH)
        .add(p);
      const tailScale = EYE / (EYE - tail.z);
      tip.set(p.x * scale, p.y * scale, 0);
      seen.set(tail.x * tailScale, tail.y * tailScale, 0).sub(tip).divideScalar(LENGTH * scale);
      let a = seen.dot(right);
      let b = seen.dot(up);
      const across = Math.hypot(a, b);
      if (across > 0.98) {
        a *= 0.98 / across;
        b *= 0.98 / across;
      }
      axis
        .copy(right)
        .multiplyScalar(a)
        .addScaledVector(up, b)
        .addScaledVector(back, Math.sqrt(1 - a * a - b * b))
        .normalize();
      group.quaternion
        .setFromUnitVectors(Z, axis)
        .multiply(spin.setFromAxisAngle(Z, dart.roll + k * Math.PI * 3));
      // and settles into how it will sit in the board over the last stretch
      group.quaternion.slerp(dart.rest, THREE.MathUtils.smoothstep(k, 0.7, 1));
      return;
    }

    if (dart.landed === null) {
      dart.landed = t;
      onLand(dart, t);
    }
    const since = t - dart.landed;

    if (dart.bounce) {
      // off the wall and down to the floor, tumbling
      const { vx, vy, vz, spin: turn } = dart.bounce;
      group.position.set(dart.x + vx * since, dart.y + vy * since - 1.7 * since * since, 0.01 + vz * since);
      group.quaternion.copy(dart.rest).multiply(q.setFromAxisAngle(X, turn * since));
      group.scale.setScalar(since < 1.2 ? 1 : 0);
      return;
    }

    group.position.set(dart.x, dart.y, -EMBED);
    // the thud shakes the dart for a moment
    const wobble = 0.09 * Math.exp(-since / 0.1) * Math.sin(since * Math.PI * 22);
    group.quaternion.copy(dart.rest).multiply(q.setFromAxisAngle(X, wobble));

    let scale = 1;
    if (dart.pullAt !== null && t > dart.pullAt) {
      const u = Math.min((t - dart.pullAt) / PULL, 1) ** 2; // eases out of the board, then goes
      group.position.addScaledVector(dart.tail, 0.12 * u);
      scale = 1 - u;
    }
    group.scale.setScalar(scale);
  });

  const flight = model.flightMaterials[dart.player % model.flightMaterials.length];
  return (
    <group ref={ref}>
      {model.body.map((part, index) => (
        <mesh key={index} geometry={part.geometry} material={part.material} />
      ))}
      {model.flights.map((geometry, index) => (
        <mesh key={`f${index}`} geometry={geometry} material={flight} />
      ))}
    </group>
  );
}

// the scoring area a dart hit, lit up for a moment
function Flash({ area, start, color }) {
  const material = useRef();
  useFrame(({ clock }) => {
    const u = Math.min((clock.elapsedTime - start) / 0.7, 1);
    if (material.current) material.current.opacity = 0.55 * (1 - u) ** 2;
  });
  return (
    <mesh position-z={0.0015} renderOrder={2}>
      <ringGeometry
        args={[area.inner, area.outer, 64, 1, area.thetaStart ?? 0, area.thetaLength ?? Math.PI * 2]}
      />
      <meshBasicMaterial ref={material} color={color} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

// The outline of a bed, in board units, as a closed line.
function bedOutline(label) {
  const target = targetOf(label);
  const z = 0.002;
  const circle = (r, steps = 48) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = (i / steps) * Math.PI * 2;
      return [Math.cos(a) * r, Math.sin(a) * r, z];
    });
  if (label === "Bull") return circle(BOARD.bullseye);
  if (label === "25") return circle(BOARD.bull);
  const centre = THREE.MathUtils.degToRad(90 - (BOARD.rotation + target.sector * 18));
  const half = THREE.MathUtils.degToRad(9);
  const arc = (r, from, to) =>
    Array.from({ length: 13 }, (_, i) => {
      const a = from + ((to - from) * i) / 12;
      return [Math.cos(a) * r, Math.sin(a) * r, z];
    });
  return [...arc(target.outer, centre - half, centre + half), ...arc(target.inner, centre + half, centre - half), arc(target.outer, centre - half, centre - half)[0]];
}

// The checkout, marked on the board: an outline round each bed of the route and
// the order to throw them. The next dart's bed is the bright one.
function OutMarkers({ route, color }) {
  const beds = useMemo(() => {
    const byLabel = new Map();
    route.forEach((label, step) => {
      if (!byLabel.has(label)) byLabel.set(label, { label, steps: [], points: bedOutline(label), target: targetOf(label) });
      byLabel.get(label).steps.push(step + 1);
    });
    return [...byLabel.values()];
  }, [route]);
  const lines = useRef([]);
  useFrame(({ clock }) => {
    // the next bed breathes, so the eye finds it
    const pulse = 0.65 + 0.35 * Math.sin(clock.elapsedTime * 4);
    beds.forEach((bed, index) => {
      const material = lines.current[index]?.material;
      if (material) material.opacity = bed.steps[0] === 1 ? pulse : 0.45;
    });
  });
  return beds.map((bed, index) => (
    <group key={bed.label}>
      <Line
        ref={(line) => (lines.current[index] = line)}
        points={bed.points}
        color={color}
        lineWidth={bed.steps[0] === 1 ? 2.5 : 1.5}
        transparent
        depthTest={false}
        renderOrder={4}
      />
      <Html
        position={[bed.target.x * 1.0, bed.target.y, 0.01]}
        center
        zIndexRange={[14, 0]}
        style={{ pointerEvents: "none" }}
      >
        <span aria-hidden="true" className={`darts-step ${bed.steps[0] === 1 ? "darts-step--next" : ""}`} style={{ "--step": color }}>
          {bed.steps.join("·")}
        </span>
      </Html>
    </group>
  ));
}

const CIRCLE = Array.from({ length: 65 }, (_, i) => {
  const angle = (i / 64) * Math.PI * 2;
  return [Math.cos(angle), Math.sin(angle), 0];
});

// The game, rendered inside the board's own frame (see board.js) by DartsBoard,
// which loads it the first time someone plays.
export default function DartsGame({ active, boardRef }) {
  const gl = useThree((state) => state.gl);
  const clock = useThree((state) => state.clock);
  const look = useLook();
  const model = useDartModel(look.ui.players);
  const gameId = useDarts((state) => state.gameId);
  const phase = useDarts((state) => state.phase);
  const game = useDarts((state) => state.game);

  const [darts, setDarts] = useState([]);
  const [flashes, setFlashes] = useState([]);
  const [labels, setLabels] = useState([]);
  const dartsRef = useRef(darts);
  dartsRef.current = darts;
  const lookRef = useRef(look);
  lookRef.current = look;

  const reticleRef = useRef();
  const zoneRef = useRef();
  const zoneLineRef = useRef();
  const dotRef = useRef();

  // frame-to-frame state lives in refs
  const pointer = useRef({ x: 0, y: 0, inside: false, down: false, touch: false });
  const holdStart = useRef(null);
  const sway = useRef(look.hand.free);
  const aim = useRef(new THREE.Vector2());
  const aimOk = useRef(false);
  const readyAt = useRef(Infinity);
  // the camera's right, up and back (towards the camera), in board units
  const view = useRef({
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    back: new THREE.Vector3(0, 0, 1),
  });
  const turnTimer = useRef(null);
  const timers = useRef(new Set());
  const ids = useRef(0);
  const scratch = useMemo(
    () => ({
      raycaster: new THREE.Raycaster(),
      ndc: new THREE.Vector2(),
      inverse: new THREE.Matrix4(),
      origin: new THREE.Vector3(),
      direction: new THREE.Vector3(),
      base: new THREE.Vector2(),
      drift: { x: 0, y: 0 },
      ink: new THREE.Color(),
      accent: new THREE.Color(),
    }),
    []
  );

  // the out for the player at the oche, with the darts they have left
  const route = useMemo(() => {
    if (!game || (phase !== "aim" && phase !== "flight")) return null;
    return checkout(game.players[game.current].remaining, dartsLeft(game));
  }, [game, phase]);

  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
  };

  const pullAll = () => {
    const t = clock.elapsedTime;
    let order = 0;
    for (const dart of dartsRef.current)
      if (dart.pullAt === null) dart.pullAt = t + 0.05 * order++;
    const pulled = new Set(dartsRef.current.map((dart) => dart.id));
    later(
      () => setDarts((current) => current.filter((dart) => !pulled.has(dart.id))),
      (PULL + 0.05 * order) * 1000 + 50
    );
  };

  // the turn's over: its callout shows, then the darts come out for the next one
  const finishTurn = () => {
    clearTimeout(turnTimer.current);
    const store = useDarts.getState();
    if (store.phase !== "turnover") return;
    if (store.game.winner === null) pullAll();
    store.endTurn();
  };

  const throwDart = (t) => {
    const store = useDarts.getState();
    if (store.phase !== "aim" || t < readyAt.current || !aimOk.current) return;
    const { scatter } = lookRef.current.hand;
    const x = aim.current.x + gaussian() * scatter;
    const y = aim.current.y + gaussian() * scatter;
    const hit = scoreAt(x, y);
    const dart = {
      id: ++ids.current,
      player: store.game.current,
      x,
      y,
      hit,
      t0: t,
      roll: Math.random() * Math.PI * 2,
      landed: null,
      pullAt: null,
      rest: null,
      tail: null,
      bounce:
        hit.ring === "wall"
          ? {
              vx: (x > 0 ? 0.12 : -0.12) + (Math.random() - 0.5) * 0.1,
              vy: 0.3 + Math.random() * 0.15,
              vz: 0.45,
              spin: 9 + Math.random() * 6,
            }
          : null,
    };
    store.setPhase("flight");
    setDarts((current) => [...current, dart]);
    if (!store.muted) playThrow();
  };

  const land = (dart, t) => {
    const { hit } = dart;
    const store = useDarts.getState();
    if (!store.muted) (hit.ring === "wall" ? playWall : playHit)(hit.ring);

    const area = hitArea(hit);
    if (area) setFlashes((current) => [...current, { id: dart.id, area, start: t }]);
    setLabels((current) => [...current, { id: dart.id, x: dart.x, y: dart.y, text: hit.label, tone: toneOf(hit) }]);
    later(() => {
      setFlashes((current) => current.filter((flash) => flash.id !== dart.id));
      setLabels((current) => current.filter((label) => label.id !== dart.id));
    }, 1100);

    if (store.recordHit(hit)) {
      clearTimeout(turnTimer.current);
      turnTimer.current = setTimeout(finishTurn, TURN_PAUSE);
    }
  };

  // entering and leaving the game
  useEffect(() => {
    if (!active) return;
    useDarts.getState().enter();
    readyAt.current = clock.elapsedTime + READY_DELAY;
    const pending = timers.current;
    const p = pointer.current;
    return () => {
      useDarts.getState().exit();
      clearTimeout(turnTimer.current);
      pending.forEach(clearTimeout);
      pending.clear();
      holdStart.current = null;
      p.inside = false;
      setDarts([]);
      setFlashes([]);
      setLabels([]);
    };
  }, [active, clock]);

  // a new game, or the setup card, takes the last game's darts out of the board
  useEffect(() => {
    if (!active) return;
    clearTimeout(turnTimer.current);
    pullAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId]);

  // aiming and throwing: press to steady, release to throw. Space works like a press.
  useEffect(() => {
    if (!active) return;
    const canvas = gl.domElement;
    const p = pointer.current;
    const track = (e) => {
      p.x = e.clientX;
      p.y = e.clientY;
      p.touch = e.pointerType === "touch";
    };
    const startHold = () => {
      const { phase: now } = useDarts.getState();
      if (now === "turnover") finishTurn(); // a press hurries the darts out
      else if ((now === "aim" || now === "flight") && holdStart.current === null)
        holdStart.current = clock.elapsedTime;
    };
    const release = () => {
      if (holdStart.current === null) return;
      holdStart.current = null;
      throwDart(clock.elapsedTime);
    };

    const onPointerMove = (e) => {
      track(e);
      if (!p.touch || p.down) p.inside = true;
    };
    const onPointerDown = (e) => {
      if (e.button !== 0) return;
      track(e);
      p.inside = true;
      p.down = true;
      canvas.setPointerCapture?.(e.pointerId);
      startHold();
    };
    const onPointerUp = () => {
      p.down = false;
      release();
      if (p.touch) p.inside = false;
    };
    const onPointerCancel = () => {
      p.down = false;
      holdStart.current = null;
      if (p.touch) p.inside = false;
    };
    const onPointerLeave = (e) => {
      if (e.pointerType !== "touch" && !p.down) p.inside = false;
    };
    // keys typed into the HUD's buttons and fields stay theirs
    const ownKey = (e) =>
      e.code === "Space" && !e.target.closest?.("button, a, input, textarea, select");
    const onKeyDown = (e) => {
      if (!ownKey(e)) return;
      e.preventDefault();
      if (!e.repeat) startHold();
    };
    const onKeyUp = (e) => {
      if (ownKey(e)) release();
    };

    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerCancel);
    canvas.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      canvas.style.cursor = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, gl, clock]);

  useFrame((state, delta) => {
    const reticle = reticleRef.current;
    if (!reticle) return;
    if (!active || !boardRef.current) {
      reticle.visible = false;
      return;
    }
    const t = state.clock.elapsedTime;
    const { raycaster, ndc, inverse, origin, direction, base } = scratch;
    const { hand, ui } = lookRef.current;

    inverse.copy(boardRef.current.matrixWorld).invert();
    const { right, up, back } = view.current;
    state.camera.matrixWorld.extractBasis(right, up, back);
    right.transformDirection(inverse);
    up.transformDirection(inverse);
    back.transformDirection(inverse);

    const hold = holdStart.current === null ? null : t - holdStart.current;
    sway.current = THREE.MathUtils.damp(sway.current, handSway(hand, hold), 9, delta);

    // where the pointer meets the board's plane
    const p = pointer.current;
    let ok = p.inside;
    if (ok) {
      const rect = gl.domElement.getBoundingClientRect();
      const y = p.y - (p.touch ? TOUCH_LIFT : 0);
      ndc.set(((p.x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, state.camera);
      origin.copy(raycaster.ray.origin).applyMatrix4(inverse);
      direction.copy(raycaster.ray.direction).transformDirection(inverse);
      ok = Math.abs(direction.z) > 1e-6;
      if (ok) {
        const k = -origin.z / direction.z;
        base.set(origin.x + direction.x * k, origin.y + direction.y * k);
        drift(t, scratch.drift);
        aim.current.set(base.x + scratch.drift.x * sway.current, base.y + scratch.drift.y * sway.current);
      }
    }
    aimOk.current = ok;

    const now = useDarts.getState().phase;
    const aiming = now === "aim" || now === "flight";
    // the reticle is the cursor while you aim; over the setup card it's the pointer
    gl.domElement.style.cursor = aiming ? "none" : "";
    reticle.visible = ok && t >= readyAt.current && aiming;
    if (!reticle.visible) return;

    // the ring around the pointer is the hand's reach: it tightens, and warms to
    // the accent, as the hand steadies. The dot is where the dart will go.
    zoneRef.current.position.set(base.x, base.y, 0.003);
    zoneRef.current.scale.setScalar(sway.current + 0.007);
    dotRef.current.position.set(aim.current.x, aim.current.y, 0.004);
    const steady = THREE.MathUtils.clamp((hand.free - sway.current) / (hand.free - hand.steady), 0, 1);
    const line = zoneLineRef.current?.material;
    if (line) {
      line.color.copy(scratch.ink.set(ui.reticle)).lerp(scratch.accent.set(ui.accent), steady ** 2);
      line.opacity = now === "aim" ? 0.9 : 0.35;
    }
  });

  return (
    <>
      <VectorBoard board={look.board} shown={active} />

      {darts.map((dart) => (
        <Dart key={dart.id} dart={dart} model={model} view={view} onLand={land} />
      ))}

      {flashes.map((flash) => (
        <Flash key={flash.id} area={flash.area} start={flash.start} color={look.ui.accent} />
      ))}

      {route && look.ui.outsOnBoard && <OutMarkers route={route} color={look.ui.accent} />}

      {labels.map((label) => (
        <Html
          key={label.id}
          // up and to the right of the point, clear of the dart's flights
          position={[label.x + 0.03, label.y + 0.028, 0.02]}
          center
          zIndexRange={[15, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div aria-hidden="true" className={`darts-hit darts-hit--${label.tone}`} style={{ "--accent": look.ui.accent }}>
            {label.text}
          </div>
        </Html>
      ))}

      <group ref={reticleRef} visible={false}>
        {/* starts tiny: the room's <Center> measures invisible things too, and a
            unit circle here once shifted the whole room */}
        <group ref={zoneRef} scale={0.02}>
          <Line ref={zoneLineRef} points={CIRCLE} lineWidth={1.5} color="#f5f5f7" transparent depthTest={false} renderOrder={5} />
        </group>
        <group ref={dotRef}>
          <mesh renderOrder={6}>
            <circleGeometry args={[0.0058, 24]} />
            <meshBasicMaterial color="#181818" transparent opacity={0.85} depthTest={false} toneMapped={false} />
          </mesh>
          <mesh renderOrder={7}>
            <circleGeometry args={[0.0033, 24]} />
            <meshBasicMaterial color="#f5f5f7" transparent depthTest={false} toneMapped={false} />
          </mesh>
        </group>
      </group>
    </>
  );
}
