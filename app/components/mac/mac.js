// The Macintosh: a transparent canvas over the homepage's field, the same dot grid, the case drawn in
// the field's ink. Its screen shows the era at the needle; dive() flies the camera into it.
//
// The dive is one continuous move that ends in a frustum match (Shader.se's trick): the camera turns to
// face the screen and pushes in until the raster exactly covers the viewport. At that instant the tube's
// bulge, corners and glare are gone, and the page drawn at full resolution has taken over, laid out so
// the screen's pixel n is the viewport's pixel n. Whatever comes next (the era page) can cut in.
import * as THREE from "three";
import { DISK, FRAGMENT, MAC, MAX_DISKS, VERTEX } from "./shader";
import { GLOW, RASTER, loadFonts, matchWindow, renderBits, renderGlow, renderSource, siteFonts } from "./screen";

const DEG = Math.PI / 180;
const SHAPES = ["square", "circle", "triangle", "diamond"];
const RESOLVES = ["bayer", "sweep", "fade"];
const LOGOS = ["off", "rainbow", "ink"];
/** The plastic, for "field ink → plastic": PMS 453 as moulded (approximate), and a bromine-yellowed case. */
const PLASTIC_NEW = "#bdb594";
const PLASTIC_AGED = "#c9a95e";

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easePow = (t, k) => (t < 0.5 ? 0.5 * (2 * t) ** k : 1 - 0.5 * (2 - 2 * t) ** k);
const hexToVec3 = (hex, out) => {
  const n = parseInt(hex.replace("#", ""), 16);
  return out.set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

function bitsTexture(w, h, mip) {
  const t = new THREE.DataTexture(new Uint8Array(w * h), w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = mip ? THREE.NearestFilter : THREE.LinearFilter; // crisp pixels up close…
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; // …averaged from afar
  t.generateMipmaps = mip;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

/**
 * @param canvas  a canvas over the field, the viewport's size
 * @param look    a normalized look (look.js)
 * @param field   the field's look: { ink, background, pixelSize, shape }
 * @param on      { arrive(era), navigate(era), back(era), frame(p, phase),
 *                  rail() → { items: [{ key, x, y, fade }], settled, near } (the disks' places on the
 *                  axis, client px: x the era's, y the bottom of its disk; settled: the era the axis
 *                  rests on; near: the era close to the needle, if one is),
 *                  load(key), eject(key) (a disk has gone all the way in / starts coming out) }
 */
export function createMac({ canvas, look: initialLook, field, on = {} }) {
  let look = initialLook;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: false, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const bits = [bitsTexture(RASTER.w, RASTER.h, true), bitsTexture(RASTER.w, RASTER.h, true)];
  const glows = [bitsTexture(GLOW.w, GLOW.h, false), bitsTexture(GLOW.w, GLOW.h, false)];
  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = sourceCanvas.height = 2;
  const source = new THREE.CanvasTexture(sourceCanvas);
  source.flipY = false;
  source.generateMipmaps = false;
  source.minFilter = source.magFilter = THREE.LinearFilter;

  const u = {
    uRes: { value: new THREE.Vector2(1, 1) },
    uCamPos: { value: new THREE.Vector3() },
    uCamRight: { value: new THREE.Vector3() },
    uCamUp: { value: new THREE.Vector3() },
    uCamFwd: { value: new THREE.Vector3() },
    uTanH: { value: 0.25 },
    uShift: { value: new THREE.Vector2() },
    uDot: { value: 2 },
    uSnap: { value: 0 },
    uShape: { value: 0 },
    uInk: { value: new THREE.Vector3() },
    uBg: { value: new THREE.Vector3() },
    uLight: { value: new THREE.Vector3() },
    uAmbient: { value: 0 },
    uContrast: { value: 1 },
    uLevel: { value: 0 },
    uRim: { value: 0 },
    uAO: { value: 0 },
    uHalo: { value: 0 },
    uHaloW: { value: 0.05 },
    uBitsA: { value: bits[0] },
    uBitsB: { value: bits[1] },
    uGlowA: { value: glows[0] },
    uGlowB: { value: glows[1] },
    uSource: { value: source },
    uSweep: { value: 1 },
    uPhosphor: { value: new THREE.Vector3() },
    uGlass: { value: new THREE.Vector3() },
    uOutside: { value: new THREE.Vector3() },
    uGlowAmt: { value: 0 },
    uCurve: { value: 0 },
    uCorner: { value: 0 },
    uGlare: { value: 0 },
    uScan: { value: 0 },
    uWindow: { value: new THREE.Vector4(0, 0, 1, 1) },
    uFlat: { value: 0 },
    uResolve: { value: 0 },
    uResolveStyle: { value: 0 },
    uLogo: { value: 1 },
    uDiskN: { value: 0 },
    uDisk: { value: Array.from({ length: MAX_DISKS }, () => new THREE.Vector4()) },
    uDiskFade: { value: new Array(MAX_DISKS).fill(0) },
    uDiskTone: { value: 0.7 },
    uDiskClear: { value: 3 },
  };
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: u,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const camera = new THREE.Camera();

  // ---------- size ----------
  const size = { w: 1, h: 1, dpr: 1 };
  function resize() {
    size.w = window.innerWidth;
    size.h = window.innerHeight;
    size.dpr = Math.min(window.devicePixelRatio || 1, 2); // the field's own cap, so the dots line up
    renderer.setPixelRatio(size.dpr);
    renderer.setSize(size.w, size.h, false);
    renderer.getDrawingBufferSize(u.uRes.value);
  }
  resize();

  // ---------- the screen's content ----------
  const fonts = siteFonts();
  let fontsReady = false;
  let content = null; // { era, shot, page (the shot, for "card, then page") }
  let shown = null; // what the tube shows now: "card" | "page" | "empty"
  let empty = false; // no disk in: the screen asks for one (setEmpty)
  let blink = true;
  let blinkTimer = 0;
  let token = 0;
  let sweepAt = -Infinity;
  let pageTimer = 0;
  let sourceKey = "";

  const modeOf = () => (look.screen.content === "page" ? "page" : "card");
  /** What the page at the resolve is: "card, then page" resolves into the page. */
  const resolveMode = () => (look.screen.content === "card" ? "card" : "page");

  function pushBits(mode, sweep = true) {
    if (!content && mode !== "empty") return;
    const c = mode === "empty" ? { mode, blink } : { era: content.era, mode, shot: content.shot };
    if (mode === "page" && !c.shot) c.mode = "card";
    const data = renderBits(c, look.screen, fonts, size.w / size.h);
    // finish any sweep under way: what was coming in is now what's going
    const [a, b] = [u.uBitsA.value, u.uBitsB.value];
    const [ga, gb] = [u.uGlowA.value, u.uGlowB.value];
    if (u.uSweep.value < 1) {
      a.image.data.set(b.image.data);
      a.needsUpdate = true;
      ga.image.data.set(gb.image.data);
      ga.needsUpdate = true;
    } else {
      // A ← B by swapping, B gets the new picture
      u.uBitsA.value = b;
      u.uBitsB.value = a;
      u.uGlowA.value = gb;
      u.uGlowB.value = ga;
    }
    const nb = u.uBitsB.value;
    const ng = u.uGlowB.value;
    nb.image.data.set(data);
    nb.needsUpdate = true;
    ng.image.data.set(renderGlow(data));
    ng.needsUpdate = true;
    shown = mode;
    sweepAt = sweep && look.screen.sweep > 0 ? performance.now() : -Infinity;
    u.uSweep.value = sweepAt === -Infinity ? 1 : 0;
  }

  function pushSource() {
    if (!content) return;
    const mode = resolveMode();
    const w = Math.round(size.w * size.dpr);
    const h = Math.round(size.h * size.dpr);
    const key = `${content.era.path}|${mode}|${w}x${h}|${look.screen.yearSize}|${look.screen.titleSize}|${!!content.shot}|${fontsReady}`;
    if (key === sourceKey) return;
    sourceKey = key;
    const c = { era: content.era, mode: mode === "page" && content.shot ? "page" : "card", shot: content.shot };
    // three allocates a texture's storage once: a new size needs a new GPU texture
    const resized = sourceCanvas.width !== w || sourceCanvas.height !== h;
    const bg = renderSource(sourceCanvas, c, look.screen, fonts, w, h);
    if (resized) source.dispose();
    hexToVec3(bg, u.uOutside.value);
    source.needsUpdate = true;
  }

  function schedulePage() {
    clearTimeout(pageTimer);
    if (look.screen.content !== "card, then page" || !content?.shot) return;
    pageTimer = setTimeout(() => pushBits("page"), look.screen.pageAfter);
  }

  /** Show an era: { era, shot } (shot: the page's screenshot, an HTMLImageElement, or null). */
  function setContent(next) {
    const same = content && content.era.path === next.era.path && content.shot === next.shot;
    content = next;
    if (same && !empty) return;
    stopBlink();
    token++;
    pushBits(modeOf());
    schedulePage();
    // the full-resolution page is only needed for a dive: built when the main thread is free
    const mine = token;
    (window.requestIdleCallback ?? ((fn) => setTimeout(fn, 60)))(() => mine === token && pushSource());
  }

  /** No disk in: the screen asks for one, its question mark blinking, until setContent. */
  function setEmpty() {
    if (empty) return;
    empty = true;
    token++;
    clearTimeout(pageTimer);
    blink = true;
    pushBits("empty");
    blinkTimer = setInterval(() => {
      blink = !blink;
      pushBits("empty", false);
    }, 600);
  }
  function stopBlink() {
    empty = false;
    clearInterval(blinkTimer);
  }

  loadFonts(fonts).then(() => {
    fontsReady = true;
    if (empty) pushBits("empty", false);
    else if (content) {
      pushBits(shown ?? modeOf(), false);
      pushSource();
    }
  });

  // ---------- look ----------
  const ink = new THREE.Vector3();
  const plastic = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  function setLook(next) {
    const prev = look;
    look = next;
    const b = look.body;
    const s = look.screen;
    hexToVec3(field.ink, ink);
    hexToVec3(PLASTIC_NEW, plastic).lerp(hexToVec3(PLASTIC_AGED, tmp), b.age);
    u.uInk.value.copy(ink).lerp(plastic, b.tint);
    hexToVec3(field.background, u.uBg.value);
    // the field's rule (core.js): CSS px × the pixel ratio, rounded, so the two grids are one
    u.uDot.value = Math.max(1, Math.round((b.dot || field.pixelSize) * size.dpr));
    u.uSnap.value = b.snap ? 1 : 0;
    u.uLogo.value = Math.max(0, LOGOS.indexOf(b.logo));
    u.uDiskTone.value = look.disk.tone;
    u.uDiskClear.value = look.disk.halo;
    u.uShape.value = Math.max(0, SHAPES.indexOf(field.shape));
    const az = b.lightAz * DEG;
    const el = b.lightEl * DEG;
    u.uLight.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
    u.uAmbient.value = b.ambient;
    u.uContrast.value = b.contrast;
    u.uLevel.value = b.level;
    u.uRim.value = b.rim;
    u.uAO.value = b.ao;
    u.uHalo.value = b.halo;
    u.uHaloW.value = b.haloWidth;
    hexToVec3(s.phosphor, u.uPhosphor.value);
    hexToVec3(s.glass, u.uGlass.value);
    u.uGlowAmt.value = s.glow;
    u.uCurve.value = s.curve;
    u.uCorner.value = s.corner;
    u.uGlare.value = s.glare;
    u.uScan.value = s.scan;
    u.uResolveStyle.value = Math.max(0, RESOLVES.indexOf(look.dive.resolve));
    // the picture changes with these: redraw it (no sweep: it's the same era)
    if (!prev || ["content", "polarity", "contrast", "bias", "yearSize", "titleSize"].some((k) => prev.screen[k] !== s[k])) {
      if (empty) pushBits("empty", false);
      else if (content) {
        const contentChanged = !prev || prev.screen.content !== s.content;
        pushBits(contentChanged ? modeOf() : shown ?? modeOf(), false);
        if (contentChanged) schedulePage();
        pushSource();
      }
    }
  }
  setLook(look);

  // ---------- the camera ----------
  const follow = { x: 0, y: 0, tx: 0, ty: 0 };
  const onPointer = (e) => {
    follow.tx = (e.clientX / size.w) * 2 - 1;
    follow.ty = (e.clientY / size.h) * 2 - 1;
  };
  window.addEventListener("pointermove", onPointer, { passive: true });

  const cam = { pos: new THREE.Vector3(), fwd: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), tanH: 0.25, shift: 0 };
  const WORLD_UP = new THREE.Vector3(0, 1, 0);
  const target = new THREE.Vector3();
  const centre = new THREE.Vector3(0, MAC.H / 2, 0);
  const screenCentre = new THREE.Vector3(MAC.SC[0], MAC.SC[1], MAC.ZG);

  /** The camera at dive progress p (0 at rest, 1 at the frustum match). */
  function place(p) {
    const st = look.stage;
    const aspect = size.w / size.h;
    const tanH = Math.tan((st.fov * DEG) / 2);
    const turn = easeInOutCubic(clamp01(p / look.dive.turn));
    const push = easePow(p, look.dive.ease);
    const free = 1 - turn;
    const yaw = lerp((st.yaw + follow.x * st.follow) * DEG, 0, turn);
    const pitch = lerp((st.pitch + follow.y * st.follow * 0.5) * DEG, 0, turn);
    // at rest: far enough that the case is `size` of the viewport's height
    const dist0 = MAC.H / (2 * tanH * st.size);
    // at the match: the raster covers the viewport (the nearer of the two fits)
    const dMatch = Math.min(MAC.RASTER[1] / tanH, MAC.RASTER[0] / (tanH * aspect));
    const dist = Math.exp(lerp(Math.log(dist0), Math.log(dMatch), push));
    target.copy(centre).lerp(screenCentre, turn);
    cam.pos.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target);
    cam.fwd.copy(target).sub(cam.pos).normalize();
    cam.right.crossVectors(cam.fwd, WORLD_UP).normalize();
    cam.up.crossVectors(cam.right, cam.fwd);
    cam.tanH = tanH;
    // the camera looks at the case's middle, so unshifted it sits centred on the axis (the viewport's
    // middle); a shifted lens moves it off, keeping verticals upright
    cam.shift = (st.lift / (size.h / 2)) * free;
    return { turn, free };
  }

  /** The camera's ray through a client point. */
  function rayAt(x, y) {
    const ndcX = (x / size.w) * 2 - 1;
    const ndcY = 1 - (y / size.h) * 2 - cam.shift;
    return new THREE.Vector3()
      .copy(cam.fwd)
      .addScaledVector(cam.right, ndcX * cam.tanH * (size.w / size.h))
      .addScaledVector(cam.up, ndcY * cam.tanH)
      .normalize();
  }

  /** Is a client point on the case (its box: the rounded corners are a few px off)? */
  const box = new THREE.Box3(new THREE.Vector3(-MAC.W / 2, 0, -MAC.D / 2), new THREE.Vector3(MAC.W / 2, MAC.H, MAC.D / 2));
  const ray = new THREE.Ray();
  function hitCase(x, y) {
    return ray.set(cam.pos, rayAt(x, y)).intersectsBox(box);
  }

  /** Is a client point on the screen's glass? */
  function hitScreen(x, y) {
    const d = rayAt(x, y);
    if (d.z > -1e-4) return false;
    const t = (MAC.ZG - cam.pos.z) / d.z;
    const gx = cam.pos.x + d.x * t - MAC.SC[0];
    const gy = cam.pos.y + d.y * t - MAC.SC[1];
    return Math.abs(gx) < MAC.GLASS[0] && Math.abs(gy) < MAC.GLASS[1];
  }

  // ---------- the disks ----------
  // Each era's disk stands over it on the axis, on a plane `depth` in front of the case. The one the
  // axis rests on goes into the slot: it flies down in front of it, tips flat (label up, shutter first)
  // and slides in (from the front the flat disk is edge-on, so the slide is kept short). Moving off ejects
  // it back to its place. A disk's dock runs 0 (on the axis) → 1 (in) at a steady rate; the path eases.
  // Only one is ever in the slot's way: a disk on its way in waits a little way out while another is
  // still coming out.
  const DOCK_SLIDE = 0.75; // the dock where the flight ends and the slide into the slot begins
  const DOCK_WAIT = 0.25; // how far one comes while the slot is busy…
  const DOCK_BUSY = 0.3; // …with another further in than this
  const disks = new Map(); // key → { key, rail (world), fade, dock }
  let disksLive = false; // the first rail starts with the disk at the needle already in
  let want = null;
  const front = new THREE.Vector3(MAC.SLOT[0], MAC.SLOT[1], MAC.ZF + DISK.H + 0.6); // flat, its edge at the slot
  const inside = new THREE.Vector3(MAC.SLOT[0], MAC.SLOT[1], MAC.ZF - DISK.H - 0.8); // all the way in
  const at = new THREE.Vector3();

  /** The world point under a client point, on the plane z. */
  function onPlane(x, y, z, out) {
    const d = rayAt(x, y);
    return out.copy(cam.pos).addScaledVector(d, (z - cam.pos.z) / d.z);
  }

  /** Where a disk is at its dock (into `out`), and its tilt. */
  function pose(dk, out) {
    if (dk.dock <= DOCK_SLIDE) {
      const s = dk.dock / DOCK_SLIDE;
      const e = easeInOutCubic(s);
      out.lerpVectors(dk.rail, front, e);
      out.z += look.disk.arc * Math.sin(Math.PI * e);
      // it comes down upright and tips back at the slot: from the front, it folds into the slot's line
      return (-Math.PI / 2) * smoothstep(0.55, 1, s);
    }
    out.lerpVectors(front, inside, smoothstep(0, 1, (dk.dock - DOCK_SLIDE) / (1 - DOCK_SLIDE)));
    return -Math.PI / 2;
  }

  function updateDisks(dt, atRest) {
    const k = look.disk;
    if (!k.show) {
      disks.clear();
      disksLive = false;
      want = null;
      u.uDiskN.value = 0;
      return;
    }
    // the axis is only read with the camera at rest (it grows and fades in a dive): the disks hold still
    const rail = atRest ? on.rail?.() : null;
    if (rail) {
      const seen = new Set();
      const z = MAC.ZF + k.depth;
      for (const it of rail.items) {
        seen.add(it.key);
        let dk = disks.get(it.key);
        if (!dk) disks.set(it.key, (dk = { key: it.key, rail: new THREE.Vector3(), fade: 0, dock: 0 }));
        onPlane(it.x, it.y, z, dk.rail).y += DISK.H;
        dk.fade = it.fade;
      }
      for (const [key, dk] of disks) if (!seen.has(key) && dk.dock === 0) disks.delete(key);
      if (!disksLive) {
        disksLive = true;
        const first = rail.near && disks.get(rail.near);
        if (first) {
          first.dock = 1;
          want = first.key;
          on.load?.(first.key);
        }
      }
      // the era the axis rests on; a nudge that keeps it near the needle leaves its disk in
      want = rail.settled ?? (want === rail.near ? want : null);
    }
    const others = (key) => {
      for (const o of disks.values()) if (o.key !== key && o.dock > DOCK_BUSY) return true;
      return false;
    };
    for (const dk of disks.values()) {
      const was = dk.dock;
      if (dk.key === want) {
        const step = dt / (k.insert / 1000);
        if (!others(dk.key)) dk.dock = Math.min(1, dk.dock + step);
        else if (dk.dock < DOCK_WAIT) dk.dock = Math.min(DOCK_WAIT, dk.dock + step);
      } else dk.dock = Math.max(0, dk.dock - dt / (k.eject / 1000));
      if (was < 1 && dk.dock >= 1) on.load?.(dk.key);
      if (was >= 1 && dk.dock < 1) on.eject?.(dk.key);
    }
    // the ones out of the Mac, those on their way first, then the nearest the middle
    const list = [...disks.values()]
      .filter((dk) => dk.dock < 1 && (dk.dock > 0 || dk.fade > 0.01))
      .sort((a, b) => b.dock - a.dock || Math.abs(a.rail.x) - Math.abs(b.rail.x))
      .slice(0, MAX_DISKS);
    list.forEach((dk, i) => {
      const tilt = pose(dk, at);
      u.uDisk.value[i].set(at.x, at.y, at.z, tilt);
      u.uDiskFade.value[i] = lerp(dk.fade, 1, smoothstep(0, 0.3, dk.dock));
    });
    u.uDiskN.value = list.length;
  }

  // ---------- the dive ----------
  const dive = { phase: "idle", era: null, t0: 0 };
  const preview = { scrub: null, cruise: false, goToPage: false };

  function start(era) {
    if (dive.phase !== "idle") return false;
    dive.phase = "in";
    dive.era = era;
    dive.t0 = performance.now();
    pushSource();
    // "card, then page": the page sweeps in now if it hasn't yet
    if (look.screen.content === "card, then page" && shown !== "page" && content?.shot) {
      clearTimeout(pageTimer);
      pushBits("page");
    }
    return true;
  }

  function back() {
    if (dive.phase === "arrived" || dive.phase === "in" || dive.phase === "gone") {
      dive.phase = "out";
      dive.t0 = performance.now();
      dive.from = lastP;
    }
  }

  function end() {
    dive.phase = "idle";
    on.back?.(dive.era);
  }

  // ---------- the frame ----------
  let raf = 0;
  let last = performance.now();
  let lastP = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const d = look.dive;

    let p = 0;
    if (dive.phase === "in") {
      p = clamp01((now - dive.t0) / d.ms);
      if (p >= 1) {
        dive.phase = "arrived";
        dive.t0 = now;
        on.arrive?.(dive.era);
      }
    } else if (dive.phase === "arrived") {
      p = 1;
      if (!preview.cruise && now - dive.t0 >= d.hold) {
        if (preview.goToPage) {
          dive.phase = "gone";
          on.navigate?.(dive.era);
        } else if (d.back <= 0) end();
        else {
          dive.phase = "out";
          dive.t0 = now;
          dive.from = 1;
        }
      }
    } else if (dive.phase === "gone") p = 1;
    else if (dive.phase === "out") {
      p = (dive.from ?? 1) * (1 - clamp01((now - dive.t0) / Math.max(d.back, 1)));
      if (p <= 0) end();
    }
    if (preview.scrub != null) p = preview.scrub;
    lastP = p;

    // the pointer's pull eases in and out
    const k = 1 - Math.exp(-dt * 6);
    follow.x += (follow.tx - follow.x) * k;
    follow.y += (follow.ty - follow.y) * k;

    place(p);
    updateDisks(dt, dive.phase === "idle" && p === 0);
    u.uCamPos.value.copy(cam.pos);
    u.uCamFwd.value.copy(cam.fwd);
    u.uCamRight.value.copy(cam.right);
    u.uCamUp.value.copy(cam.up);
    u.uTanH.value = cam.tanH;
    u.uShift.value.set(0, cam.shift);
    u.uFlat.value = smoothstep(d.flatten, 1, p);
    u.uResolve.value = clamp01((p - d.resolveFrom) / (1 - d.resolveFrom));
    const win = matchWindow(size.w / size.h);
    u.uWindow.value.set(win.x, win.y, win.w, win.h);
    u.uSweep.value = sweepAt === -Infinity ? 1 : clamp01((now - sweepAt) / look.screen.sweep);

    renderer.render(scene, camera);
    on.frame?.(p, dive.phase);
  }
  raf = requestAnimationFrame(frame);

  let resizeTimer = 0;
  const onResize = () => {
    resize();
    setLook(look);
    clearTimeout(resizeTimer);
    // the match window follows the viewport's shape: lay the picture out again once it settles
    resizeTimer = setTimeout(() => {
      if (empty) return pushBits("empty", false);
      if (!content) return;
      pushBits(shown ?? modeOf(), false);
      pushSource();
    }, 150);
  };
  window.addEventListener("resize", onResize);

  return {
    setLook,
    setContent,
    setEmpty,
    hitCase,
    hitScreen,
    dive: start,
    back,
    get phase() {
      return dive.phase;
    },
    /** Lab only: hold the dive at a progress (null lets it run), hold inside, or go on to the page. */
    preview(next) {
      Object.assign(preview, next);
    },
    destroy() {
      cancelAnimationFrame(raf);
      clearTimeout(pageTimer);
      clearTimeout(resizeTimer);
      clearInterval(blinkTimer);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("resize", onResize);
      bits.forEach((t) => t.dispose());
      glows.forEach((t) => t.dispose());
      source.dispose();
      material.dispose();
      quad.geometry.dispose();
      renderer.dispose();
    },
  };
}
