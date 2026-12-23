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
 *                  rail() → { items: [{ key, x, y, fade }], target } (the disks' places on the axis,
 *                  client px: each era's dot; fade: the axis's own toward the sides; target: the era the
 *                  axis is sent to or rests on, null mid-drag; the caller holds the axis until its disk
 *                  is in),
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
    uDiskB: { value: Array.from({ length: MAX_DISKS }, () => new THREE.Vector4(1, 0, 0, 0)) }, // scale, fade, off the axis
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
  // Each era's disk sits on the axis in its dot's place, on a plane `behind` the case: the Mac stands in
  // front of the axis, so a disk the axis carries past the middle goes behind it. The era the axis is
  // sent to (a key, a tap, a drag let go) sends its disk off at once; the axis holds still meanwhile (the
  // lab keeps it until the disk is in), so nothing slides under a disk in flight. The one in the Mac
  // comes out first, on the other side, and goes back to its era (at the needle, behind the case: the
  // axis then carries it out). The new one lifts off where it stands and flies one curve at one eased
  // pace, with no stops: toward you and down beside the case to the slot's height, across in front of the
  // chin, tipping flat (label up, shutter first), and straight in. Off the axis it grows to a real disk's
  // size beside the Mac.
  //
  // A disk: rail (live: its era's dot, on the plane), from (the flight's far end: frozen at lift-off,
  // easing back onto the rail on the way back), each with a scale and a fade; side (±1, the side of the
  // case it passes); dock (0 on the axis, 1 in: linear in time, eased along the path); wait (s before it
  // flies); off (lifted off the axis).
  const disks = new Map();
  let disksLive = false; // the first rail starts with the disk at the needle already in
  let want = null;
  const PASS_X = MAC.W / 2 + DISK.W + 1.5; // where it comes down beside the case, clear of it
  const mouth = new THREE.Vector3(MAC.SLOT[0], MAC.SLOT[1], MAC.ZF + DISK.H + 0.6); // flat, its edge just off the face
  const inside = new THREE.Vector3(MAC.SLOT[0], MAC.SLOT[1], MAC.ZF - DISK.H - 0.8); // all the way in
  // The path, measured from the slot out (so the part near the slot holds still while the far end moves):
  // straight out (C), across the chin (B), then off to the axis (A).
  const NC = 6;
  const NB = 32;
  const NA = 40;
  const path = { pts: new Float32Array((NC + NB + NA + 1) * 3), len: new Float32Array(NC + NB + NA + 1), n: 0, mouth: 0, beside: 0 };
  const bz = Array.from({ length: 4 }, () => new THREE.Vector3());
  const pt = new THREE.Vector3();
  const at = new THREE.Vector3();
  const easeInOutSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);

  /** The world point under a client point, on the plane z. */
  function onPlane(x, y, z, out) {
    const d = rayAt(x, y);
    return out.copy(cam.pos).addScaledVector(d, (z - cam.pos.z) / d.z);
  }

  /** The scale at which a disk at `p` is `size` of the viewport's height tall. */
  function scaleAt(p) {
    const depth = (p.x - cam.pos.x) * cam.fwd.x + (p.y - cam.pos.y) * cam.fwd.y + (p.z - cam.pos.z) * cam.fwd.z;
    return (look.disk.size * depth * cam.tanH) / DISK.H;
  }

  function pushPoint(p) {
    const i = path.n;
    const o = i * 3;
    path.pts[o] = p.x;
    path.pts[o + 1] = p.y;
    path.pts[o + 2] = p.z;
    path.len[i] = i === 0 ? 0 : path.len[i - 1] + Math.hypot(p.x - path.pts[o - 3], p.y - path.pts[o - 2], p.z - path.pts[o - 1]);
    path.n++;
  }
  /** Samples of the cubic Bézier bz[0..3], its first left out (the last part's end). */
  function bezier(n) {
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const s = 1 - t;
      pt.set(0, 0, 0)
        .addScaledVector(bz[0], s * s * s)
        .addScaledVector(bz[1], 3 * s * s * t)
        .addScaledVector(bz[2], 3 * s * t * t)
        .addScaledVector(bz[3], t * t * t);
      pushPoint(pt);
    }
  }

  /** Disk dk's way between the slot and its far end on the axis, coming down on its side of the case. */
  function buildPath(dk) {
    const { from, side } = dk;
    const zPass = mouth.z + look.disk.arc; // it crosses in front of the face by this much more than a flat disk's half
    const besideX = side * PASS_X;
    path.n = 0;
    pushPoint(inside);
    for (let i = 1; i <= NC; i++) pushPoint(pt.lerpVectors(inside, mouth, i / NC));
    path.mouth = path.len[path.n - 1];
    // across in front of the chin at the slot's height: out of the slot, then sideways to beside the case
    bz[0].copy(mouth);
    bz[1].set(mouth.x, mouth.y, zPass);
    bz[2].set(besideX - side * 0.55 * Math.abs(mouth.x - besideX), mouth.y, zPass);
    bz[3].set(besideX, mouth.y, zPass);
    bezier(NB);
    path.beside = path.len[path.n - 1];
    // up and back to the axis: toward you off it, or, should its era be behind the case, out from behind
    // it first (and back behind it, on the way back)
    const escape = Math.max(0, PASS_X + 1 - side * from.x);
    bz[0].set(besideX, mouth.y, zPass);
    bz[1].set(besideX + side * 0.35 * from.distanceTo(bz[0]), mouth.y, zPass);
    bz[2].set(from.x + side * escape, from.y, lerp(from.z + 0.45 * (zPass - from.z), from.z, clamp01(escape / 4)));
    bz[3].copy(from);
    bezier(NA);
  }

  /** The point at arc length s from the slot. */
  function along(s, out) {
    const { len, pts, n } = path;
    let i = 1;
    while (i < n - 1 && len[i] < s) i++;
    const t = clamp01((s - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]));
    const a = (i - 1) * 3;
    const b = i * 3;
    return out.set(lerp(pts[a], pts[b], t), lerp(pts[a + 1], pts[b + 1], t), lerp(pts[a + 2], pts[b + 2], t));
  }

  function newDisk(key) {
    const v = () => new THREE.Vector3();
    return { key, rail: v(), railScale: 1, railFade: 0, from: v(), fromScale: 1, fromFade: 0, side: 1, dock: 0, wait: 0, off: false, deep: false, in: false };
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
      const z = -MAC.D / 2 - k.behind - 0.2;
      for (const it of rail.items) {
        seen.add(it.key);
        let dk = disks.get(it.key);
        if (!dk) disks.set(it.key, (dk = newDisk(it.key)));
        dk.railScale = scaleAt(onPlane(it.x, it.y, z, dk.rail));
        dk.railFade = it.fade;
      }
      for (const [key, dk] of disks) if (!seen.has(key) && !dk.off) disks.delete(key);
      const first = !disksLive && rail.target && disks.get(rail.target);
      if (first) {
        disksLive = true;
        Object.assign(first, { dock: 1, off: true, in: true, fromScale: first.railScale, fromFade: first.railFade });
        first.from.copy(first.rail);
        on.load?.(first.key);
      }
      // where the axis is sent; mid-drag (no target yet) the disk in stays in
      if (disksLive && rail.target) want = rail.target;
    }
    const follow = 1 - Math.exp(-dt / 0.12);
    const coming = want && disks.get(want);
    if (coming && !coming.off) {
      // lift off where it stands, on its side of the case
      Object.assign(coming, { off: true, fromScale: coming.railScale, fromFade: coming.railFade, wait: k.settle / 1000 });
      coming.from.copy(coming.rail);
      coming.side = Math.sign(coming.from.x) || 1;
    }
    for (const dk of disks.values()) {
      const was = dk.dock;
      if (dk === coming) {
        if (dk.wait > 0) dk.wait -= dt;
        else {
          // the slot takes one at a time: it holds halfway while another is still on its way out
          const busy = [...disks.values()].some((o) => o !== dk && o.dock > 0.45);
          const next = dk.dock + dt / (k.insert / 1000);
          dk.dock = Math.min(1, busy ? Math.min(next, Math.max(dk.dock, 0.55)) : next);
        }
      } else if (dk.off) {
        // out of the slot, it passes the case on the side the new one doesn't (mid-flight it keeps its side)
        if (was >= 1) dk.side = coming ? -coming.side : Math.sign(dk.rail.x) || 1;
        dk.wait = 0;
        dk.dock = Math.max(0, dk.dock - dt / (k.eject / 1000));
        // back to its era, wherever that is by now
        dk.from.lerp(dk.rail, follow);
        dk.fromScale = lerp(dk.fromScale, dk.railScale, follow);
        dk.fromFade = lerp(dk.fromFade, dk.railFade, follow);
        if (dk.dock === 0 && dk.from.distanceToSquared(dk.rail) < 0.0025) dk.off = false;
      }
    }
    // the ones out of the Mac: those off the axis first, then the nearest the middle
    const list = [...disks.values()]
      .filter((dk) => dk.dock < 1 && (dk.off || dk.railFade > 0.01))
      .sort((a, b) => b.off - a.off || Math.abs(a.rail.x) - Math.abs(b.rail.x))
      .slice(0, MAX_DISKS);
    list.forEach((dk, i) => {
      let tilt = 0;
      let scale = dk.railScale;
      let fade = dk.railFade;
      let free = 0;
      if (!dk.off) at.copy(dk.rail);
      else {
        buildPath(dk);
        const total = path.len[path.n - 1];
        const s = (1 - easeInOutSine(dk.dock)) * total;
        along(s, at);
        // upright off the axis and down beside the case; it tips flat crossing the chin, flat into the slot
        tilt = (-Math.PI / 2) * (1 - smoothstep(path.mouth, path.beside, s));
        // a real disk's size beside the case, the axis's size on it
        scale = Math.exp(Math.log(dk.fromScale) * smoothstep(path.beside, total, s));
        fade = lerp(1, dk.fromFade, smoothstep(lerp(path.beside, total, 0.6), total, s));
        free = 1 - smoothstep(lerp(path.beside, total, 0.7), total, s);
        dk.deep = s <= path.mouth * 0.5;
      }
      u.uDisk.value[i].set(at.x, at.y, at.z, tilt);
      u.uDiskB.value[i].set(scale, fade, free, 0);
    });
    u.uDiskN.value = list.length;
    // A disk counts as in once it's halfway into the slot (from the front the rest of the push is out of
    // sight): its era comes up then. One going back out is out at its first move.
    for (const dk of disks.values()) {
      const isIn = dk === coming && (dk.dock >= 1 || (dk.off && dk.deep));
      if (isIn && !dk.in) on.load?.(dk.key);
      if (!isIn && dk.in) on.eject?.(dk.key);
      dk.in = isIn;
    }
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
