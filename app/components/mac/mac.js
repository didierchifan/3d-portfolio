// The Macintosh: a transparent canvas over the homepage's field, the same dot grid, the case drawn in
// the field's ink. Its screen shows the era at the needle; dive() flies the camera into it.
//
// The dive is one continuous move that ends in a frustum match (Shader.se's trick): the camera turns to
// face the screen and pushes in until the raster exactly covers the viewport. At that instant the tube's
// bulge, corners and glare are gone, and the page drawn at full resolution has taken over, laid out so
// the screen's pixel n is the viewport's pixel n. Whatever comes next (the era page) can cut in.
// Back from a page, it runs the other way: from the match, out of the screen (comeBack, back.js).
import * as THREE from "three";
import { DISK, FRAGMENT, MAC, MAX_DISKS, VERTEX } from "./shader";
import { GLOW, RASTER, flipOver, loadFonts, readMeBits, renderBits, renderGlow, renderSource, siteFonts, watchOver, wordsMask } from "./screen";
import { NARROW } from "./shots";

const DEG = Math.PI / 180;
const SHAPES = ["square", "circle", "triangle", "diamond"];
const RESOLVES = ["bayer", "sweep", "fade"];
const LOGOS = ["off", "rainbow", "ink"];
/** A phone's dive: the page reflows into the phone's layout over this share of its window's narrowing, a
 *  breakpoint passed on the way (short, so the two layouts are seen together only briefly). */
const REFLOW = [0.3, 0.7];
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
 * @param on      { arrive(era), navigate(era, { live }) (live: the page itself is on the screen), back(era), frame(p, phase),
 *                  home(era) (back from a page, out of the screen and at rest),
 *                  hover(over) (with setInvite on, the mouse came onto the case, or left it),
 *                  rail() → { items: [{ key, x, y, fade, endX, endFade }], target, floor, label } (the
 *                  disks' places on the axis, client px: each era's dot; fade: the axis's own toward the
 *                  sides; endX, endFade: the same once the axis has brought the target under the needle;
 *                  target: the era the axis is sent to or rests on, null mid-drag; the caller holds the
 *                  axis until releases(target); floor: the client y the name under the Mac stays above,
 *                  label: that name's height, px),
 *                  label(key, x, y, alpha) (the disk stopped under the Mac: its name's middle and top,
 *                  client px, every frame; key null when there's none),
 *                  load(key), eject(key) (a disk has gone in / starts coming out) }
 */
export function createMac({ canvas, look: initialLook, field, on = {} }) {
  let look = initialLook;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: false, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const bits = [bitsTexture(RASTER.w, RASTER.h, true), bitsTexture(RASTER.w, RASTER.h, true)];
  const glows = [bitsTexture(GLOW.w, GLOW.h, false), bitsTexture(GLOW.w, GLOW.h, false)];
  // a phone's: the page as the window will show it, which the dive narrows the desktop's page into
  const windowBits = bitsTexture(RASTER.w, RASTER.h, true);
  const windowGlow = bitsTexture(GLOW.w, GLOW.h, false);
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
    uRaster: { value: new THREE.Vector2(MAC.RASTER[0], MAC.RASTER[1]) },
    uFlat: { value: 0 },
    uResolve: { value: 0 },
    uResolveStyle: { value: 0 },
    uLive: { value: 0 },
    uBitsM: { value: windowBits },
    uGlowM: { value: windowGlow },
    uBox: { value: RASTER.w / 2 },
    uReflow: { value: 0 },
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
  let content = null; // { era, shot (the desktop's screenshot), phone (the phone's, on a phone) }
  let shown = null; // what the tube shows now: "card" | "page" | "empty"
  let empty = false; // no disk in: the screen asks for one (setEmpty)
  let blink = true;
  let blinkTimer = 0;
  let token = 0;
  let sweepAt = -Infinity;
  let pageTimer = 0;
  let sourceKey = "";
  let windowKey = "";
  let reading = false; // the dive waits on its page: the watch on the screen (setBusy)
  let plain = null; // …and the picture without it, to put back as it sets off ({ bits, glow })
  // The project's sentence (words.js, setWords): the disk's Read Me ("page"), which takes the screen, or
  // captions over the picture ("over"). Its letters, one bit: { mask, bands } (screen.js wordsMask).
  let words = null;
  let wordsKey = "";
  let wordsInk = null;
  let picture = null; // the picture as drawn, without captions over it

  const modeOf = () => (look.screen.content === "page" ? "page" : "card");
  /** What the screen shows at rest: the Read Me while it's open. */
  const restMode = () => (words?.kind === "page" ? "readme" : modeOf());
  /** What the page at the resolve is: "card, then page" resolves into the page. */
  const resolveMode = () => (look.screen.content === "card" ? "card" : "page");

  // On a phone the Mac at rest is a desktop: its screen shows the page as a desktop does, laid out on the
  // whole raster. The dive narrows it to the window's share of the raster (the match window) and it
  // reflows into the phone's layout, the page the dive lands on. Elsewhere both are the window's.
  const narrow = () => size.w / size.h < NARROW;
  const phoneLayout = () => narrow() && look.dive.phone === "desktop, then phone";

  // The lit area on the glass. 1984's raster (MAC.RASTER) sits inside the glass, a dark margin round it.
  // Fitted to the display (look.image.fit), it grows evenly, its pixels kept square, until it covers the
  // glass, the tube's bulge included; its sides then go behind the bezel. `view` (screen.js WHOLE_RASTER)
  // says which middle part of it is on the glass, and which the match window may use: kept clear of the
  // glass's round corners, so the dive never ends with the bezel in the viewport's corners.
  const GLASS_R = 1; // the glass's corner radius (shader.js: the opening's walls end on it)
  const CLEAR = GLASS_R * (1 - Math.SQRT1_2); // a box this far inside the glass keeps its corners on it
  const rasterHalf = [MAC.RASTER[0], MAC.RASTER[1]];
  const view = { glass: [1, 1], match: [1, 1] };
  function sizeRaster() {
    const grow = Math.max(MAC.GLASS[0] / MAC.RASTER[0], MAC.GLASS[1] / MAC.RASTER[1]);
    const across = MAC.GLASS[0] / (MAC.RASTER[0] * grow);
    const k = look.image.fit === "the display" ? grow * (1 + look.screen.curve * (1 + across * across)) : 1;
    rasterHalf[0] = MAC.RASTER[0] * k;
    rasterHalf[1] = MAC.RASTER[1] * k;
    view.glass = [Math.min(1, MAC.GLASS[0] / rasterHalf[0]), Math.min(1, MAC.GLASS[1] / rasterHalf[1])];
    view.match = [Math.min(1, (MAC.GLASS[0] - CLEAR) / rasterHalf[0]), Math.min(1, (MAC.GLASS[1] - CLEAR) / rasterHalf[1])];
    u.uRaster.value.set(rasterHalf[0], rasterHalf[1]);
  }

  /** The aspect the picture at rest is laid out for: the raster's own on a phone (matchWindow: all of it). */
  const restAspect = () => (phoneLayout() ? (RASTER.w * view.match[0]) / (RASTER.h * view.match[1]) : size.w / size.h);
  /** The screenshot of the page as the window shows it, and the one the screen shows at rest. */
  const windowShot = () => (narrow() && content.phone) || content.shot;
  const restShot = () => (phoneLayout() ? content.shot : windowShot());

  function pushBits(mode, sweep = true) {
    if (!content && mode !== "empty") return;
    if (mode === "readme" && !wordsInk) mode = modeOf();
    plain = null;
    let data;
    if (mode === "readme") data = readMeBits(wordsInk.mask, words.era, look.screen.polarity);
    else {
      // the screenshot in its box (look.image) only here, at rest: the dive's pictures are the whole page
      const c = mode === "empty" ? { mode, blink } : { era: content.era, mode, shot: restShot(), watch: reading, frame: look.image };
      if (mode === "page" && !c.shot) c.mode = "card";
      data = renderBits(c, look.screen, fonts, restAspect(), view);
    }
    picture = mode === "readme" || mode === "empty" ? null : data;
    if (picture && words?.kind === "over") data = flipOver(picture, wordsInk, look.words.edge);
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

  /** A phone's: the page in the window's layout, one bit, for the dive to narrow into (only it needs it). */
  function pushWindow() {
    if (!content || !phoneLayout()) return;
    const mode = resolveMode();
    const shot = windowShot();
    const s = look.screen;
    const key = `${content.era.path}|${mode}|${size.w}x${size.h}|${s.yearSize}|${s.titleSize}|${s.polarity}|${s.contrast}|${s.bias}|${shot?.src}|${fontsReady}|${view.match}`;
    if (key === windowKey) return;
    windowKey = key;
    const data = renderBits({ era: content.era, mode: mode === "page" && shot ? "page" : "card", shot }, s, fonts, size.w / size.h, view);
    windowBits.image.data.set(data);
    windowBits.needsUpdate = true;
    windowGlow.image.data.set(renderGlow(data));
    windowGlow.needsUpdate = true;
  }

  function pushSource() {
    if (!content) return;
    pushWindow();
    const mode = resolveMode();
    const shot = windowShot();
    const w = Math.round(size.w * size.dpr);
    const h = Math.round(size.h * size.dpr);
    const key = `${content.era.path}|${mode}|${w}x${h}|${look.screen.yearSize}|${look.screen.titleSize}|${shot?.src}|${fontsReady}`;
    if (key === sourceKey) return;
    sourceKey = key;
    const c = { era: content.era, mode: mode === "page" && shot ? "page" : "card", shot };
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
    pageTimer = setTimeout(() => words?.kind !== "page" && pushBits("page"), look.screen.pageAfter);
  }

  /** Show an era: { era, shot, phone } (the page's screenshots, desktop and phone: HTMLImageElements, or null). */
  function setContent(next) {
    const same = content && content.era.path === next.era.path && content.shot === next.shot && content.phone === next.phone;
    content = next;
    if (same && !empty) return;
    stopBlink();
    token++;
    pushBits(restMode());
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
  /**
   * The Mac reading a disk: the watch on the screen, over what it shows. Stamped on the picture there
   * and taken off by putting the picture back, not by drawing it again: that takes a few frames' time,
   * and it would land as the camera sets off.
   */
  function setBusy(on) {
    if (reading === on) return;
    reading = on;
    if (empty || !content) return;
    const nb = u.uBitsB.value;
    const ng = u.uGlowB.value;
    if (on) {
      plain = { bits: nb.image.data.slice(), glow: ng.image.data.slice() };
      watchOver(nb.image.data, restAspect(), view);
      ng.image.data.set(renderGlow(nb.image.data));
    } else if (plain) {
      nb.image.data.set(plain.bits);
      ng.image.data.set(plain.glow);
      plain = null;
    } else return pushBits(shown ?? modeOf(), false); // drawn again while it read: drawn again without
    nb.needsUpdate = true;
    ng.needsUpdate = true;
  }
  function stopBlink() {
    empty = false;
    clearInterval(blinkTimer);
  }

  /**
   * The words as words.js has them now (null: none), redrawn only when they change: the Read Me sweeps in
   * and out like any new picture and is written in place; captions are laid over the picture in place.
   * Only at rest: a dive takes them off (start) and the screen is the page's then.
   */
  function setWords(next) {
    const key = next?.key ?? "";
    if (key === wordsKey) return;
    wordsKey = key;
    words = next;
    wordsInk = next ? wordsMask(next, rasterScale(), fonts, view.glass[0]) : null;
    if (empty || !content || dive.phase !== "idle") return;
    if (next?.kind === "page") {
      if (shown === "readme") redraw(readMeBits(wordsInk.mask, next.era, look.screen.polarity));
      else pushBits("readme");
    } else if (shown === "readme") pushBits(modeOf());
    else if (picture) redraw(next ? flipOver(picture, wordsInk, look.words.edge) : picture);
  }
  /** The picture on the screen (or coming in, mid-sweep), changed in place. */
  function redraw(data) {
    const nb = u.uBitsB.value;
    const ng = u.uGlowB.value;
    nb.image.data.set(data);
    nb.needsUpdate = true;
    ng.image.data.set(renderGlow(data));
    ng.needsUpdate = true;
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
    // the lit area grown or not: the words are laid out on it again
    const was = rasterHalf[0];
    sizeRaster();
    const regrown = was !== rasterHalf[0];
    if (regrown && words) wordsInk = wordsMask(words, rasterScale(), fonts, view.glass[0]);
    // the picture changes with these: redraw it (no sweep: it's the same era)
    if (
      !prev ||
      regrown ||
      prev.dive.phone !== look.dive.phone ||
      ["content", "polarity", "contrast", "bias", "yearSize", "titleSize"].some((k) => prev.screen[k] !== s[k]) ||
      Object.keys(look.image).some((k) => prev.image[k] !== look.image[k])
    ) {
      if (empty) pushBits("empty", false);
      else if (content) {
        const contentChanged = !prev || prev.screen.content !== s.content;
        pushBits(contentChanged ? restMode() : shown ?? modeOf(), false);
        if (contentChanged) schedulePage();
        pushSource();
      }
    }
  }
  setLook(look);

  // ---------- the camera ----------
  const follow = { x: 0, y: 0, tx: 0, ty: 0 };
  // The invitation (look.invite): ready to go in (setInvite, MacHome), the camera leans toward the Mac by
  // a share of its distance, more with a mouse on the case. `v` is the lean now; a dive holds it and
  // spends it by the match. `x`, `y`: the mouse (client px; -1 off the page or for a finger).
  const invite = { on: false, v: 0, over: false, x: -1, y: -1 };
  const still = window.matchMedia("(prefers-reduced-motion: reduce)"); // motion reduced: it invites without leaning
  const onPointer = (e) => {
    follow.tx = (e.clientX / size.w) * 2 - 1;
    follow.ty = (e.clientY / size.h) * 2 - 1;
    const mouse = e.pointerType === "mouse";
    invite.x = mouse ? e.clientX : -1;
    invite.y = mouse ? e.clientY : -1;
  };
  const onLeave = () => (invite.x = invite.y = -1);
  window.addEventListener("pointermove", onPointer, { passive: true });
  document.documentElement.addEventListener("mouseleave", onLeave);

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
    // …nearer by the invitation's lean, which the push spends: at the match it's gone
    const dist0 = (MAC.H / (2 * tanH * st.size)) * (1 - invite.v);
    // at the match: the raster covers the viewport (the nearer of the two fits), or the part of it the
    // match window may use, once it has grown past the glass
    const dMatch = Math.min((rasterHalf[1] * view.match[1]) / tanH, (rasterHalf[0] * view.match[0]) / (tanH * aspect));
    const dist = Math.exp(lerp(Math.log(dist0), Math.log(dMatch), push));
    // leaning in, it already looks a touch toward the screen
    target.copy(centre).lerp(screenCentre, turn + (1 - turn) * Math.min(1, invite.v * 2));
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

  /** The match window in the raster's texture space, from the glass's own proportions (the camera's
   *  match is computed from them): exactly what becomes the viewport. The bits' layout uses the pixel
   *  grid's (512 × 342, screen.js matchWindow), a twentieth of a percent apart: past a pixel at the match. */
  function glassWindow() {
    const aspect = size.w / size.h;
    const [sx, sy] = view.match;
    const ra = (rasterHalf[0] * sx) / (rasterHalf[1] * sy);
    const w = (aspect >= ra ? 1 : aspect / ra) * sx;
    const h = (aspect >= ra ? ra / aspect : 1) * sy;
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }

  /** A world point → client px (the camera as last placed), into out[i], out[i + 1]. */
  const rel = new THREE.Vector3();
  function project(x, y, z, out, i) {
    rel.set(x, y, z).sub(cam.pos);
    const depth = rel.dot(cam.fwd);
    const nx = rel.dot(cam.right) / (depth * cam.tanH * (size.w / size.h));
    const ny = rel.dot(cam.up) / (depth * cam.tanH);
    out[i] = ((nx + 1) / 2) * size.w;
    out[i + 1] = ((1 - ny - cam.shift) / 2) * size.h;
  }

  /** The screen's match window (the part of the raster that becomes the viewport) as it stands on the
   *  flat glass, projected: client px, top left, top right, bottom right, bottom left. At the match it is
   *  the viewport's own corners. */
  const corners = new Array(8).fill(0);
  function windowQuad() {
    const win = glassWindow();
    const xs = [win.x, win.x + win.w, win.x + win.w, win.x];
    const ys = [win.y, win.y, win.y + win.h, win.y + win.h];
    for (let i = 0; i < 4; i++) {
      project(MAC.SC[0] + (2 * xs[i] - 1) * rasterHalf[0], MAC.SC[1] + (1 - 2 * ys[i]) * rasterHalf[1], MAC.ZG, corners, i * 2);
    }
    return corners;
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

  // ---------- where things are, for the words (words.js) ----------
  /** Raster px a CSS px with the Mac at rest, square on (the pointer's turn and any lean left out, so the
   *  words don't break into new rows as the Mac moves): the words' size on the screen is in CSS px. */
  function rasterScale() {
    const tanH = Math.tan((look.stage.fov * DEG) / 2);
    const dist = MAC.H / (2 * tanH * look.stage.size);
    return RASTER.w / ((rasterHalf[0] * size.h) / ((dist - MAC.ZG) * tanH));
  }
  const rect8 = new Array(8).fill(0);
  /** A client box round four world points (the camera as last placed). */
  function boxOf(xs, ys, z) {
    for (let i = 0; i < 4; i++) project(xs[i], ys[i], z, rect8, i * 2);
    const px = [rect8[0], rect8[2], rect8[4], rect8[6]];
    const py = [rect8[1], rect8[3], rect8[5], rect8[7]];
    return { left: Math.min(...px), right: Math.max(...px), top: Math.min(...py), bottom: Math.max(...py) };
  }
  /** The case's front, client px. */
  const caseBox = () => boxOf([-MAC.W / 2, MAC.W / 2, MAC.W / 2, -MAC.W / 2], [MAC.H, MAC.H, 0, 0], MAC.ZF);
  /** The raster on the glass (the part of it on the glass), client px. */
  const screenBox = () => {
    const [hx, hy] = [rasterHalf[0] * view.glass[0], rasterHalf[1] * view.glass[1]];
    const [x0, x1] = [MAC.SC[0] - hx, MAC.SC[0] + hx];
    const [y0, y1] = [MAC.SC[1] + hy, MAC.SC[1] - hy];
    return boxOf([x0, x1, x1, x0], [y0, y0, y1, y1], MAC.ZG);
  };

  // ---------- the disks ----------
  // Each era's disk stands on the axis in its dot's place, on a plane `behind` the case (the Mac stands in
  // front of the axis). The era the axis is sent to (a key, a tap, a drag let go) sends its disk to the
  // Mac. Every disk goes in and comes out by one spot: under the Mac, centred, in front of it, where it
  // stops with its year and name under it (on.label).
  //
  // Out: the drive shoves the disk in the Mac out, fast, and it stops dead, sticking out of the slot. A
  // beat. A hand draws it straight out, flat, and brings it down under the Mac, standing it up as it goes.
  // It stops there a moment, then rises onto its year, which the axis is sliding out to meet it, landing a
  // hair past its place and settling.
  // In: the new one lifts off its year, timed to get under the Mac just as the old one leaves, comes down
  // beside the case and across under it, and stops there. Then it goes up in front of the chin, tipping
  // flat, lined up before it touches the slot, is pushed in, and the drive takes the last of it with a
  // short, firm pull and a small drop.
  // Only one disk is ever in the "column" (under the Mac, up to the slot, and in it). The axis holds still
  // (the page keeps it, releases()) until the new disk has left its year, so no disk slides under one
  // lifting off; it glides as the two pass under the Mac, so the old one lands on its year beside the Mac,
  // never behind it.
  //
  // A disk is on the "rail" (its era's dot, live), "in" the Mac, or "moving" through legs. A leg with a
  // path rebuilds it every frame from where the leg began (p0) to its live end, and walks it by arc length
  // at an eased pace. Pose: pos, tilt (0 upright, LIE flat), scale (1 a real disk), fade, free (off the
  // axis: its clearing). rail/end: its era's dot now, and once the axis is where it's sent.
  const disks = new Map();
  let disksLive = false; // the first rail starts with the disk at the needle already in
  let want = null;
  let railY = 0; // the axis line's client y
  let lastFlight = 80; // a flight from the axis's length (cm): partial flights take a share of the time
  const LIE = -Math.PI / 2; // flat: label up, shutter first
  const SX = MAC.SLOT[0];
  const SY = MAC.SLOT[1];
  const LEN = 2 * DISK.H; // shutter to label
  const IN_Z = MAC.ZF - DISK.H - 0.8; // all the way in
  const MOUTH_Z = MAC.ZF + DISK.H + 0.6; // flat, its shutter just off the face: clear of the slot
  const HALF_Z = (IN_Z + MOUTH_Z) / 2;
  const PASS_X = MAC.W / 2 + DISK.W + 1.5; // beside the case, clear of it
  const besideX = (side) => side * PASS_X;
  // Where a disk stops under the Mac: centred, in front of it, below its foot (measureUnder). y: its centre
  // (world); floor: the client y its name must stay above (the how-to line's top), label: its name's height.
  const under = { y: -2 * DISK.H, floor: Infinity, label: 0 };
  const drives = () => look.disk.insertMode === "the drive takes it";
  const pops = () => look.disk.ejectMode === "pop, then lift";
  const passZ = () => MOUTH_Z + look.disk.arc; // across the chin, this far in front of the face
  const latchZ = () => IN_Z + look.disk.inject * LEN; // where the hand lets go and the drive takes it
  const popZ = () => MAC.ZF - DISK.H + look.disk.pop * LEN; // as far as the drive shoves it out
  const sunk = () => (drives() ? look.disk.drop / 10 : 0); // dropped onto the hub (cm)
  const inSlot = (p) => p.z < MOUTH_Z - 0.01 && Math.abs(p.x - SX) < 0.5;
  const underAt = (out) => out.set(0, under.y, passZ());
  const nearUnder = (p) => Math.abs(p.x) < 0.5 && Math.abs(p.y - under.y) < 0.5 && Math.abs(p.z - passZ()) < 0.5;
  // the column: from under the Mac up to the slot, in front of the case (and in the slot), as wide as the
  // case and a disk more each side, so the one coming and the one going are never side by side under it
  const COL = MAC.W / 2 + DISK.W;
  const inColumn = (p) => p.z > MAC.ZF - LEN && Math.abs(p.x) < COL && p.y < SY + DISK.H + 1 && p.y > under.y - DISK.H - 1.5;
  const CROSS = 0.2; // s: the one coming gets to the column this long after the one going has left it

  const easeInOutSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
  const timeAt = (f) => Math.acos(1 - 2 * clamp01(f)) / Math.PI; // when easeInOutSine reaches f
  const easeInQuad = (t) => t * t;
  const easeOutBack = (t, c) => 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
  // from rest, gathering speed, a hair past the end and back to still: a weight set down
  const easeLand = (t) => easeOutBack(1 - Math.cos((Math.PI * t) / 2), look.disk.overshoot);
  /** When easeLand first reaches f. */
  const landAt = (f) => {
    for (let i = 1; i <= 64; i++) if (easeLand(i / 64) >= f) return i / 64;
    return 1;
  };
  const logLerp = (a, b, t) => Math.exp(lerp(Math.log(a), Math.log(b), t));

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

  /** A world point's client point. */
  const toCam = new THREE.Vector3();
  const client = { x: 0, y: 0 };
  function toClient(p) {
    toCam.copy(p).sub(cam.pos);
    const depth = toCam.dot(cam.fwd);
    client.x = ((toCam.dot(cam.right) / (depth * cam.tanH * (size.w / size.h)) + 1) * size.w) / 2;
    client.y = ((1 - toCam.dot(cam.up) / (depth * cam.tanH) - cam.shift) * size.h) / 2;
    return client;
  }

  /** Where under the Mac a disk stops: `look.disk.under` of its own height below the case's foot, and high
   *  enough that its name, under it, clears the how-to line. Tight, it gives way to the line, not the Mac. */
  function measureUnder() {
    const z = passZ();
    const foot = toClient(spot.set(0, 0, MAC.ZF)).y;
    const h = toClient(spot.set(0, -DISK.H, z)).y - toClient(spot.set(0, DISK.H, z)).y; // its height on screen
    const best = foot + (look.disk.under + 0.5) * h;
    const lowest = under.floor - under.label - look.disk.gap - 0.5 * h;
    const cy = Math.max(foot + 0.5 * h + 2, Math.min(best, lowest));
    under.y = onPlane(toClient(spot.set(0, 0, z)).x, cy, z, spot).y;
  }
  /** Where a disk stopped under the Mac has its year and name: their middle and top, client px (on.label's). */
  function underLabel() {
    const z = passZ();
    const x = toClient(spot.set(0, under.y, z)).x;
    const y = toClient(spot.set(0, under.y - DISK.H, z)).y + look.disk.gap;
    return { x, y };
  }

  // ---- paths: polylines walked by arc length, with marks (a, b) a leg's pose keys to ----
  const MAXP = 128;
  const path = { pts: new Float32Array(MAXP * 3), len: new Float32Array(MAXP), n: 0, a: 0, b: 0, c: 0 };
  const bz = Array.from({ length: 4 }, () => new THREE.Vector3());
  const tA = new THREE.Vector3();
  const tB = new THREE.Vector3();
  const tC = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const uAt = new THREE.Vector3();

  function push(x, y, z) {
    const i = path.n;
    if (i >= MAXP) return;
    const o = i * 3;
    path.len[i] = i === 0 ? 0 : path.len[i - 1] + Math.hypot(x - path.pts[o - 3], y - path.pts[o - 2], z - path.pts[o - 1]);
    path.pts[o] = x;
    path.pts[o + 1] = y;
    path.pts[o + 2] = z;
    path.n++;
  }
  const here = () => path.len[path.n - 1];
  function tail(out) {
    const o = (path.n - 1) * 3;
    return out.set(path.pts[o], path.pts[o + 1], path.pts[o + 2]);
  }
  function begin(p) {
    path.n = 0;
    path.a = path.b = path.c = 0;
    push(p.x, p.y, p.z);
  }
  function lineTo(x, y, z, n) {
    const o = (path.n - 1) * 3;
    const [x0, y0, z0] = [path.pts[o], path.pts[o + 1], path.pts[o + 2]];
    for (let i = 1; i <= n; i++) push(lerp(x0, x, i / n), lerp(y0, y, i / n), lerp(z0, z, i / n));
  }
  /** A cubic Bézier from where the path is, through controls c1 and c2, to p. */
  function curveTo(c1, c2, p, n) {
    tail(bz[0]);
    bz[1].copy(c1);
    bz[2].copy(c2);
    bz[3].copy(p);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const s = 1 - t;
      const w0 = s * s * s;
      const w1 = 3 * s * s * t;
      const w2 = 3 * s * t * t;
      const w3 = t * t * t;
      push(
        w0 * bz[0].x + w1 * bz[1].x + w2 * bz[2].x + w3 * bz[3].x,
        w0 * bz[0].y + w1 * bz[1].y + w2 * bz[2].y + w3 * bz[3].y,
        w0 * bz[0].z + w1 * bz[1].z + w2 * bz[2].z + w3 * bz[3].z,
      );
    }
  }
  /** The point at arc length s; past the end it carries on the way the path ended (an overshoot). */
  function along(s, out) {
    const { len, pts, n } = path;
    if (n < 2) return out.set(pts[0], pts[1], pts[2]);
    let i = 1;
    while (i < n - 1 && len[i] < s) i++;
    const t = Math.max(0, (s - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]));
    const a = (i - 1) * 3;
    const b = i * 3;
    return out.set(lerp(pts[a], pts[b], t), lerp(pts[a + 1], pts[b + 1], t), lerp(pts[a + 2], pts[b + 2], t));
  }

  /** In, the first half: from P down beside the case on its side and in under it, to the spot under the
   *  Mac (from behind the case, out from behind it first; from in front of it, low, straight there). */
  function buildCome(P, side) {
    const pz = passZ();
    underAt(uAt);
    begin(P);
    if (P.z > MAC.ZF && P.y < SY) {
      // already in front of the case, low (it was on its way out): straight under it
      tA.set(lerp(P.x, uAt.x, 0.35), lerp(P.y, uAt.y, 0.7), Math.max(P.z, pz));
      tB.set(lerp(P.x, uAt.x, 0.75), uAt.y, pz);
      curveTo(tA, tB, uAt, 32);
      return;
    }
    let ox = side * Math.max(side * P.x, PASS_X);
    if (side * P.x < PASS_X && P.z < MAC.ZF) {
      // behind the case: out beside it first, still behind it
      ox = side * (PASS_X + 1);
      tC.set(ox, P.y, Math.min(P.z, -MAC.D / 2 - 1));
      tA.set(lerp(P.x, ox, 0.6), P.y, P.z);
      tB.set(ox, P.y, lerp(P.z, tC.z, 0.5));
      curveTo(tA, tB, tC, 24);
    }
    // down beside the case, coming forward, then in under its foot
    tail(tC);
    tA.set(ox + side * 0.06 * Math.abs(ox), lerp(tC.y, uAt.y, 0.75), lerp(tC.z, pz, 0.85));
    tB.set(lerp(ox, uAt.x, 0.5), uAt.y, pz);
    curveTo(tA, tB, uAt, 48);
  }

  /** In, the second half: from P (under the Mac) up in front of the chin to the slot, lined up with it,
   *  and into it as far as z. Marks: a in front of the slot, b its mouth. */
  function buildRise(P, z) {
    const pz = passZ();
    begin(P);
    tA.set(P.x, lerp(P.y, SY, 0.55), pz);
    tB.set(SX, lerp(P.y, SY, 0.9), pz);
    tC.set(SX, SY, pz);
    curveTo(tA, tB, tC, 32);
    path.a = here();
    lineTo(SX, SY, MOUTH_Z, 4);
    path.b = here();
    lineTo(SX, SY, z, 8);
  }

  /** Out: from P in the slot straight out, flat, then down under the Mac, in front of the chin, standing
   *  up as it goes. Marks: a clear of the slot, b under the Mac. */
  function buildHand(P) {
    const pz = passZ();
    underAt(uAt);
    begin(P);
    if (P.z < MOUTH_Z) lineTo(SX, SY, MOUTH_Z, 6);
    path.a = here();
    tail(tC);
    tA.set(tC.x, tC.y, pz);
    tB.set(uAt.x, lerp(uAt.y, tC.y, 0.5), pz);
    curveTo(tA, tB, uAt, 32);
    path.b = here();
  }

  /** Back: from P up and over, coming down onto T (its year) from `land` above it. */
  function buildBack(P, T) {
    begin(P);
    const low = P.y < 0; // set aside under the case: it heads off along under it, then up to its year
    let side = (low ? Math.sign(T.x) : Math.sign(P.x)) || 1;
    if (side * T.x < -PASS_X && P.z > -MAC.D / 2) {
      // its year is on the other side: carried across in front, low, under the screen
      const x2 = besideX(-side);
      const pz = Math.max(P.z, passZ());
      tA.set(lerp(P.x, x2, 0.3), SY, pz + 2);
      tB.set(lerp(P.x, x2, 0.7), SY, pz + 2);
      tC.set(x2, SY, pz);
      curveTo(tA, tB, tC, 24);
      side = -side;
    }
    tail(tC);
    // its year behind the case: it comes at it from outside the case
    const escape = Math.max(0, PASS_X + 1 - side * T.x);
    const land = look.disk.land;
    if (low) tA.set(lerp(tC.x, T.x, 0.5), tC.y, tC.z);
    else tA.set(lerp(tC.x, T.x, 0.35), Math.max(tC.y, T.y) + land, tC.z);
    tB.set(T.x + side * escape, T.y + land, T.z);
    curveTo(tA, tB, T, 40);
  }

  // ---- the disks and their legs ----
  function newDisk(key) {
    const v = () => new THREE.Vector3();
    return {
      key,
      state: "rail",
      dir: 0,
      legs: [],
      leg: null,
      lt: 0,
      pos: v(),
      tilt: 0,
      droop: 0,
      scale: 1,
      fade: 0,
      free: 0,
      p0: v(),
      tilt0: 0,
      droop0: 0,
      scale0: 1,
      fade0: 0,
      free0: 0,
      rail: v(),
      railScale: 1,
      railFade: 0,
      end: v(),
      endScale: 1,
      endFade: 0,
      side: 1,
      loaded: false,
      inCol: false,
    };
  }
  function railPose(d) {
    d.pos.copy(d.rail);
    d.tilt = d.droop = 0;
    d.scale = d.railScale;
    d.fade = d.railFade;
    d.free = 0;
  }
  function inPose(d) {
    d.pos.set(SX, SY - sunk(), IN_Z);
    d.tilt = LIE;
    d.droop = 0;
    d.scale = d.fade = d.free = 1;
  }
  function load(d) {
    if (d.loaded) return;
    d.loaded = true;
    on.load?.(d.key);
  }
  function unload(d) {
    if (!d.loaded) return;
    d.loaded = false;
    on.eject?.(d.key);
  }

  // Legs: { kind, dur(d) ms, guard (holds short of a busy column), track (a hold on the rail), useEnd
  // (back to where its year will be) }.
  const Leg = {
    hold: (ms, track = false) => ({ kind: "hold", track, dur: () => ms }),
    beat: () => ({ kind: "hold", dur: () => look.disk.beat }),
    rest: () => ({ kind: "hold", dur: () => look.disk.rest }), // under the Mac, going in
    stay: () => ({ kind: "hold", dur: () => look.disk.stay }), // under the Mac, coming out
    come: (share) => ({ kind: "come", guard: true, dur: () => look.disk.come * share }),
    rise: () => ({ kind: "rise", dur: () => look.disk.rise }),
    push:() => ({ kind: "push", dur: (d) => 140 + (500 * Math.abs(d.p0.z - (drives() ? latchZ() : IN_Z))) / LEN }),
    pull: () => ({ kind: "pull", dur: () => look.disk.injectMs }),
    pop: () => ({ kind: "pop", dur: () => look.disk.popMs }),
    hand: () => ({ kind: "hand", dur: () => look.disk.eject }),
    back: (useEnd) => ({ kind: "back", useEnd, dur: () => look.disk.back }),
  };

  /** Disk d's pose at time t (0..1) of its leg L. */
  function poseAt(d, L, t) {
    switch (L.kind) {
      case "hold":
        if (L.track) railPose(d);
        else {
          d.pos.copy(d.p0);
          d.tilt = d.tilt0;
          d.droop = d.droop0;
          d.scale = d.scale0;
          d.fade = d.fade0;
          d.free = d.free0;
        }
        return;
      case "come": {
        // down under the Mac, standing, growing to a real disk's size on the way
        buildCome(d.p0, d.side);
        const n = here();
        const s = easeInOutSine(t) * n;
        along(s, d.pos);
        d.tilt = lerp(d.tilt0, 0, smoothstep(0, 0.5 * n, s));
        d.droop = lerp(d.droop0, 0, smoothstep(0, 0.3 * n, s));
        d.scale = logLerp(d.scale0, 1, smoothstep(0, 0.7 * n, s));
        d.fade = lerp(d.fade0, 1, smoothstep(0, 0.3 * n, s));
        d.free = lerp(d.free0, 1, smoothstep(0, 0.2 * n, s));
        return;
      }
      case "rise": {
        // up to the slot, tipping flat: flat and lined up by the time it's in front of it
        buildRise(d.p0, drives() ? latchZ() : IN_Z);
        const a = Math.max(path.a, 1e-3);
        const s = easeInOutSine(t) * here();
        along(s, d.pos);
        d.tilt = lerp(d.tilt0, LIE, smoothstep(0.1 * a, a, s));
        d.droop = lerp(d.droop0, 0, smoothstep(0, a, s));
        d.scale = logLerp(d.scale0, 1, smoothstep(0, a, s));
        d.fade = lerp(d.fade0, 1, smoothstep(0, a, s));
        d.free = lerp(d.free0, 1, smoothstep(0, a, s));
        return;
      }
      case "push": {
        // a hand pushes it along the slot, flat
        const e = easeInOutSine(t);
        d.pos.set(SX, lerp(d.p0.y, SY, e), lerp(d.p0.z, drives() ? latchZ() : IN_Z, e));
        d.tilt = lerp(d.tilt0, LIE, e);
        d.droop = lerp(d.droop0, 0, smoothstep(0, 0.4, t)); // levelled first
        d.scale = logLerp(d.scale0, 1, e);
        d.fade = lerp(d.fade0, 1, e);
        d.free = lerp(d.free0, 1, e);
        return;
      }
      case "pull":
        // the drive takes it: gathering speed to a dead stop, and down onto the hub
        d.pos.set(SX, d.p0.y - sunk() * smoothstep(0.65, 1, t), lerp(d.p0.z, IN_Z, easeInQuad(t)));
        d.tilt = LIE;
        d.droop = 0;
        d.scale = d.fade = d.free = 1;
        return;
      case "pop":
        // off the hub, then shoved out, fast, stopping dead; as it stops, its end tips down onto the
        // slot's lip with a small knock, and you see its face
        d.pos.set(SX, lerp(d.p0.y, SY, smoothstep(0, 0.35, t)), lerp(d.p0.z, popZ(), easeOutBack(t, 0.8)));
        d.tilt = LIE;
        d.droop = look.disk.tip * DEG * easeOutBack(smoothstep(0.35, 1, t), 1.6);
        d.scale = d.fade = d.free = 1;
        return;
      case "hand": {
        buildHand(d.p0);
        const s = easeInOutSine(t) * here();
        along(s, d.pos);
        // the hand levels it as it starts to draw it; flat while any of it is in the slot, it stands up
        // once it's clear of the case, on its way down
        d.droop = lerp(d.droop0, 0, smoothstep(0, 0.45 * path.a, s));
        d.tilt = lerp(d.tilt0, 0, smoothstep(path.a, path.b, s));
        const e = clamp01(t * 3);
        d.scale = logLerp(d.scale0, 1, e);
        d.fade = lerp(d.fade0, 1, e);
        d.free = lerp(d.free0, 1, e);
        return;
      }
      case "back": {
        // to where its year will be once the axis is there; landing, onto wherever it is by then
        const k = L.useEnd ? smoothstep(0.5, 1, t) : 1;
        goal.lerpVectors(d.end, d.rail, k);
        buildBack(d.p0, goal);
        const e = easeLand(t);
        along(e * here(), d.pos);
        const c = clamp01(e);
        d.tilt = lerp(d.tilt0, 0, smoothstep(0, 0.4, c));
        d.droop = lerp(d.droop0, 0, smoothstep(0, 0.4, c));
        d.scale = logLerp(d.scale0, lerp(d.endScale, d.railScale, k), c);
        d.fade = lerp(d.fade0, lerp(d.endFade, d.railFade, k), smoothstep(0.4, 1, c));
        d.free = lerp(d.free0, 0, smoothstep(0.6, 1, c));
        return;
      }
    }
  }

  /** The next leg, from where the last one left it; with none left, it's in or on its year. */
  function next(d) {
    d.p0.copy(d.pos);
    d.tilt0 = d.tilt;
    d.droop0 = d.droop;
    d.scale0 = d.scale;
    d.fade0 = d.fade;
    d.free0 = d.free;
    d.lt = 0;
    d.leg = d.legs.shift() ?? null;
    if (d.leg) return;
    if (d.dir > 0) {
      d.state = "in";
      inPose(d);
      load(d);
    } else {
      d.state = "rail";
      railPose(d);
    }
  }
  function plan(d, legs, dir) {
    d.legs = legs;
    d.dir = dir;
    d.state = "moving";
    next(d);
  }

  function step(d, dt, columnBusy) {
    const L = d.leg;
    const dur = Math.max(1, L.dur(d)) / 1000;
    let lt = d.lt + dt;
    if (columnBusy && L.guard && !inColumn(d.pos)) {
      // only one disk in the column: short of it, it holds while another is in it
      poseAt(d, L, Math.min(1, lt / dur));
      if (inColumn(d.pos)) lt = d.lt;
    }
    d.lt = lt;
    const t = Math.min(1, lt / dur);
    poseAt(d, L, t);
    if (t >= 1) next(d);
  }

  /** The arc length at which the path as built first goes into the column (inside: true) or out of it. */
  function columnAt(inside) {
    for (let i = 0; i < path.n; i++) {
      if (inColumn(spot.set(path.pts[i * 3], path.pts[i * 3 + 1], path.pts[i * 3 + 2])) === inside) return path.len[i];
    }
    return here();
  }

  /** How long (s) until disk o, on its way out, has left the column: on its way back to its year. */
  function clearIn(o) {
    let t = 0;
    const queue = o.leg ? [o.leg, ...o.legs] : o.legs;
    for (const L of queue) {
      const used = L === o.leg ? o.lt : 0;
      const dur = L.dur(o) / 1000;
      if (L.kind === "back") {
        buildBack(L === o.leg ? o.p0 : underAt(uAt), o.end);
        return t + Math.max(0, landAt(columnAt(false) / here()) * dur - used);
      }
      t += Math.max(0, dur - used);
    }
    return t;
  }

  /** Send disk c to the Mac: the one in it (or on its way) comes out first, and c goes in. */
  function send(c) {
    const k = look.disk;
    const out = [...disks.values()].filter((o) => o !== c && (o.state === "in" || (o.state === "moving" && o.dir > 0)));
    // it comes down on its year's side; from behind the case, on the side the one coming out won't use
    if (c.state === "rail") c.side = Math.abs(c.pos.x) < PASS_X && out[0] ? -Math.sign(out[0].end.x) || 1 : Math.sign(c.pos.x) || 1;
    else c.side = Math.sign(c.pos.x) || c.side;
    for (const o of out) {
      unload(o);
      const kind = o.leg?.kind;
      if (o.leg?.track) {
        // it hadn't lifted off yet
        o.state = "rail";
        o.leg = null;
        o.legs = [];
        railPose(o);
      } else if (o.state === "in") plan(o, [...(pops() ? [Leg.pop(), Leg.beat()] : []), Leg.hand(), Leg.stay(), Leg.back(true)], -1);
      else if (kind === "rise" || kind === "push" || kind === "pull" || inSlot(o.pos)) {
        // in the slot, or on its way up to it: taken out as if it had been in
        plan(o, [Leg.hand(), Leg.stay(), Leg.back(true)], -1);
      } else if (nearUnder(o.pos)) plan(o, [Leg.back(true)], -1); // waiting under the Mac: back from there
      else plan(o, [Leg.back(false)], -1); // on its way: straight back to its year
    }

    const legs = [];
    let lead = 0; // s until it gets to the column
    if (c.state === "moving" && inSlot(c.pos)) {
      // still in the slot: pushed back in
      if (!(drives() && c.pos.z <= latchZ() + 0.01)) legs.push(Leg.push());
    } else if (c.state === "moving" && inColumn(c.pos)) {
      // under the Mac, or on its way down there: back up into the slot
      if (nearUnder(c.pos)) legs.push(Leg.rest());
      legs.push(Leg.rise());
    } else {
      buildCome(c.pos, c.side);
      const total = here();
      const share = c.state === "rail" ? 1 : Math.min(1, Math.max(0.35, Math.sqrt(total / lastFlight)));
      if (c.state === "rail") lastFlight = total;
      lead = (timeAt(columnAt(true) / total) * k.come * share) / 1000;
      legs.push(Leg.come(share), Leg.rest(), Leg.rise());
    }
    if (drives()) legs.push(Leg.pull());
    // it lifts off when it will get to the column a moment after the last one has left it
    let clear = 0;
    for (const o of disks.values()) if (o !== c && o.inCol && o.state === "moving") clear = Math.max(clear, clearIn(o) + CROSS);
    const settle = c.state === "rail" ? k.settle / 1000 : 0;
    const hold = settle + Math.max(0, clear - lead - settle);
    if (hold > 0) legs.unshift(Leg.hold(hold * 1000, c.state === "rail"));
    plan(c, legs, 1);
  }

  /** Has the disk of era `key` left the axis (dropped its own height below it, on its way under the Mac),
   *  or gone in? Till then the page holds the axis still, so no disk slides under one lifting off. */
  function releases(key) {
    const d = disks.get(key);
    if (!look.disk.show || !d || d.state === "in") return true;
    if (d.state !== "moving" || d.dir < 0 || d.leg?.track) return false;
    if (d.leg?.kind !== "come") return true;
    return toClient(d.pos).y - railY > look.disk.size * size.h;
  }

  function updateDisks(dt, atRest) {
    const k = look.disk;
    if (!k.show) {
      disks.clear();
      disksLive = false;
      want = null;
      u.uDiskN.value = 0;
      on.label?.(null, 0, 0, 0);
      return;
    }
    // the axis is only read with the camera at rest (it grows and fades in a dive)
    const rail = atRest ? on.rail?.() : null;
    if (rail) {
      under.floor = rail.floor ?? size.h;
      under.label = rail.label ?? 0;
    }
    if (atRest) measureUnder();
    if (rail) {
      const seen = new Set();
      const z = -MAC.D / 2 - k.behind - 0.2;
      for (const it of rail.items) {
        seen.add(it.key);
        let d = disks.get(it.key);
        if (!d) disks.set(it.key, (d = newDisk(it.key)));
        d.railScale = scaleAt(onPlane(it.x, it.y, z, d.rail));
        d.railFade = it.fade;
        d.endScale = scaleAt(onPlane(it.endX ?? it.x, it.y, z, d.end));
        d.endFade = it.endFade ?? it.fade;
        if (d.state === "rail") railPose(d);
        railY = it.y;
      }
      for (const [key, d] of disks) if (!seen.has(key) && d.state === "rail") disks.delete(key);
      const first = !disksLive && rail.target && disks.get(rail.target);
      if (first) {
        disksLive = true;
        first.state = "in";
        inPose(first);
        load(first);
      }
      // where the axis is sent; mid-drag (no target yet) the disk in stays in
      if (disksLive && rail.target) want = rail.target;
    }
    const coming = want && disks.get(want);
    if (coming && (coming.state === "rail" || (coming.state === "moving" && coming.dir < 0))) send(coming);

    for (const d of disks.values()) {
      if (d.state === "rail") railPose(d);
      else if (d.state === "moving") {
        let busy = false;
        if (d.dir > 0) for (const o of disks.values()) busy ||= o !== d && o.inCol;
        step(d, dt, busy);
        // one gliding in counts as in once it's halfway into the slot (the rest is out of sight)
        if (d.state === "moving" && d.dir > 0 && !drives() && inSlot(d.pos) && d.pos.z <= HALF_Z) load(d);
      }
    }
    for (const d of disks.values()) d.inCol = d.state === "in" || (d.state === "moving" && inColumn(d.pos));

    // its year and name under the disk stopped under the Mac: they show as it comes to the spot and go as
    // it leaves, following it
    let named = null;
    let alpha = 0;
    if (atRest && k.label !== "off") {
      underAt(uAt);
      for (const d of disks.values()) {
        if (d.state !== "moving" || (d.dir < 0 && k.label === "going in")) continue;
        const a = 1 - smoothstep(0.3 * DISK.H, 1.2 * DISK.H, d.pos.distanceTo(uAt));
        if (a > alpha) [named, alpha] = [d, a];
      }
    }
    if (named) {
      const x = toClient(named.pos).x;
      const y = toClient(spot.set(named.pos.x, named.pos.y - DISK.H * named.scale, named.pos.z)).y;
      on.label?.(named.key, x, y + k.gap, alpha);
    } else on.label?.(null, 0, 0, 0);

    // the ones out of the Mac: those off the axis first, then the nearest the middle
    const list = [...disks.values()]
      .filter((d) => d.state === "moving" || (d.state === "rail" && d.railFade > 0.01))
      .sort((a, b) => (b.state === "moving") - (a.state === "moving") || Math.abs(a.rail.x) - Math.abs(b.rail.x))
      .slice(0, MAX_DISKS);
    list.forEach((d, i) => {
      let { y, z } = d.pos;
      if (d.droop !== 0) {
        // tipped about the slot's lower lip, where the disk's underside meets the face: its end out of
        // the slot goes down, the end in the Mac up (out of sight)
        const a = y - (SY - DISK.T);
        const b = z - MAC.ZF;
        const c = Math.cos(d.droop);
        const s = Math.sin(d.droop);
        y = SY - DISK.T + a * c - b * s;
        z = MAC.ZF + a * s + b * c;
      }
      u.uDisk.value[i].set(d.pos.x, y, z, d.tilt + d.droop);
      u.uDiskB.value[i].set(d.scale, d.fade, d.free, 0);
    });
    u.uDiskN.value = list.length;
  }

  // ---------- the dive ----------
  const dive = { phase: "idle", era: null, t0: 0, snap: null };
  const preview = { scrub: null, cruise: false, goToPage: false };

  function start(era) {
    if (dive.phase !== "idle") return false;
    setWords(null); // the screen is the page's from here: its words go (a Read Me sweeps out)
    dive.era = era;
    dive.t0 = performance.now();
    // its page still loading: the Mac reads the disk first, still, the watch on its screen
    if (look.dive.wait > 0 && live?.loading(era)) {
      dive.phase = "reading";
      setBusy(true);
    } else go();
    return true;
  }

  /** The camera sets off. */
  function go() {
    setBusy(false);
    dive.phase = "in";
    dive.t0 = performance.now();
    pushSource();
    // "card, then page": the page sweeps in now if it hasn't yet
    if (look.screen.content === "card, then page" && shown !== "page" && content?.shot) {
      clearTimeout(pageTimer);
      pushBits("page");
    }
  }

  function back() {
    if (dive.phase === "reading") {
      setBusy(false);
      return end();
    }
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

  // ---------- back from a page: out of the screen ----------
  // The dive the other way (back.js): the camera starts at the match, the era left on the screen, and
  // holds there until pullOut(); then it pulls back out over `dive.out` ms. With the picture of the page
  // left (`snap`), that picture rides the glass and gives way to the one-bit screen as the resolve would,
  // the canvas showing the bits under it; without one, the screen resolves out of its own picture.
  function comeBack(era) {
    dive.era = era;
    dive.phase = "home";
    dive.t0 = null;
    dive.snap = null;
    // the disks stand where they do with the camera at rest: it pulls back out to them, as it dived from them
    place(0);
    updateDisks(0, true);
    pushSource();
  }
  function pullOut(snap) {
    if (dive.phase !== "home") return;
    dive.snap = snap;
    dive.t0 = performance.now();
    pushSource();
  }

  // ---------- the frame ----------
  let raf = 0;
  let last = performance.now();
  let lastP = 0;
  let hidden = false; // setHidden: out of sight (a phone's lock screen), it keeps time but doesn't draw
  let live = null; // setLive: the era's page itself, under the canvas (live.js)
  let liveChosen = false;
  let liveOn = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    tick(now);
  }
  function tick(now) {
    const dt = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    const d = look.dive;

    let p = 0;
    let goNow = false; // on to the page, once this frame is drawn
    // the page has drawn: the dive goes. Read long enough, it goes without it, into the screenshot: a
    // page still loading would stop the camera on the way.
    if (dive.phase === "reading") {
      if (live?.ready(dive.era)) go();
      else if (now - dive.t0 >= d.wait) {
        live?.release();
        go();
      }
    }
    if (dive.phase === "in") {
      p = clamp01((now - dive.t0) / d.ms);
      if (p >= 1) {
        dive.phase = "arrived";
        dive.t0 = now;
        on.arrive?.(dive.era);
        // going on to the page, it goes from the frame the dive lands on: the page holds that frame
        // while it loads (MacHome's arrive.js), so the hold is spent loading it
        if (preview.goToPage && !preview.cruise) {
          dive.phase = "gone";
          goNow = true;
        }
      }
    } else if (dive.phase === "arrived") {
      p = 1;
      if (!preview.cruise && now - dive.t0 >= d.hold) {
        if (preview.goToPage) {
          dive.phase = "gone";
          goNow = true;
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
    let home = false; // back from a page, and out: once this frame is drawn
    if (dive.phase === "home") {
      p = dive.t0 == null ? 1 : 1 - clamp01((now - dive.t0) / Math.max(d.out, 1));
      if (p <= 0) {
        dive.phase = "idle";
        home = true;
      }
    }
    if (preview.scrub != null) p = preview.scrub;
    lastP = p;

    // the invitation: at rest the lean eases toward its mark (none, ready, the mouse on the case); a dive,
    // and its way back out, hold it where it was, so the camera sets off from the lean without a jump
    if (dive.phase === "idle" && p === 0) {
      const over = invite.on && !hidden && invite.x >= 0 && hitCase(invite.x, invite.y);
      if (over !== invite.over) on.hover?.((invite.over = over));
      const to = invite.on && !still.matches ? (over ? look.invite.hover : look.invite.rest) : 0;
      invite.v += (to - invite.v) * (1 - Math.exp(-dt / (look.invite.ease / 1000)));
    } else if (invite.over) on.hover?.((invite.over = false));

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
    // the glass is flat by the time it resolves, so the page can show through it as it is (live.js)
    u.uFlat.value = smoothstep(d.flatten, Math.max(d.resolveFrom, d.flatten + 0.01), p);
    const resolved = clamp01((p - d.resolveFrom) / (1 - d.resolveFrom));
    // back from a page with its picture over the screen: the bits under it, the picture is the resolve
    u.uResolve.value = dive.snap ? 0 : resolved;
    // the page itself or its screenshot: chosen as the resolve begins, the page if it has drawn by then
    if (p <= d.resolveFrom || dive.phase === "idle") {
      liveChosen = false;
      liveOn = false;
    } else if (!liveChosen) {
      liveChosen = true;
      liveOn = !!live?.ready(dive.era);
    }
    u.uLive.value = liveOn ? 1 : 0;
    const quad = windowQuad();
    live?.show(quad);
    const win = glassWindow();
    u.uWindow.value.set(win.x, win.y, win.w, win.h);
    // a phone's: the desktop's page narrows to the window and reflows into the phone's layout, by the
    // resolve (and back out of it, the other way)
    if (phoneLayout() && p > 0) {
      const to = Math.min(d.narrowTo, d.resolveFrom);
      const from = Math.min(d.narrowFrom, to - 0.01);
      if (p > from) pushWindow(); // drawn already, unless the dive came before the main thread was free
      u.uBox.value = lerp(1, win.w, smoothstep(from, to, p)) * (RASTER.w / 2);
      u.uReflow.value = smoothstep(lerp(from, to, REFLOW[0]), lerp(from, to, REFLOW[1]), p);
    } else {
      u.uBox.value = RASTER.w / 2;
      u.uReflow.value = 0;
    }
    u.uSweep.value = sweepAt === -Infinity ? 1 : clamp01((now - sweepAt) / look.screen.sweep);
    if (dive.snap) {
      if (dive.phase === "home" && resolved > 0) dive.snap.show(quad, resolved, { style: d.resolve, win });
      else {
        // all given way: the screen is the Mac's own again
        dive.snap.end();
        dive.snap = null;
      }
    }

    if (!hidden) renderer.render(scene, camera);
    on.frame?.(p, dive.phase);
    if (goNow) on.navigate?.(dive.era, { live: liveOn });
    if (home) on.home?.(dive.era);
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
    /** The era's page itself, to show through the screen as it resolves: { loading(era), ready(era), show(quad), release() } (live.js). */
    setLive(l) {
      live = l;
    },
    /** Out of sight, it stops drawing (the disks and the dive keep time). */
    setHidden(h) {
      hidden = !!h;
    },
    hitCase,
    hitScreen,
    /** The project's sentence on the screen, as words.js has it now: { kind: "page" | "over", key, … } or null. */
    setWords,
    /** For the words: raster px a CSS px at rest; the case's front and the raster, client px; the spot under the Mac's name. */
    rasterScale,
    /** The raster's middle share across that is on the glass (words.js: its margins are measured in it). */
    glassShare: () => view.glass[0],
    caseBox,
    screenBox,
    underLabel,
    releases,
    /** Ready to go in (MacHome: the disk in, everything still): the Mac leans in and the case invites (on.hover). */
    setInvite(on) {
      invite.on = !!on;
    },
    /** Draws what the canvas shows into a 2D context, w × h: the dive's last frame, for the page to take over. */
    snapshot(g, w, h) {
      renderer.render(scene, camera); // the drawing buffer is only readable in the task that drew it
      g.drawImage(canvas, 0, 0, w, h);
    },
    dive: start,
    back,
    /** Back from an era's page: the camera at the match, `era` on the screen, holding till pullOut. */
    comeBack,
    /** …and out of the screen: `snap`, the picture of the page left ({ show(quad, r, view), end() }, back.js), or null. */
    pullOut,
    /** Draws a frame now, outside the animation frames (a view transition holds them while the page is swapped). */
    paint() {
      tick(performance.now());
    },
    get phase() {
      return dive.phase;
    },
    /** Lab only: hold the dive at a progress (null lets it run), hold inside, or go on to the page. */
    preview(next) {
      Object.assign(preview, next);
    },
    destroy() {
      cancelAnimationFrame(raf);
      dive.snap?.end();
      clearTimeout(pageTimer);
      clearTimeout(resizeTimer);
      clearInterval(blinkTimer);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("resize", onResize);
      bits.forEach((t) => t.dispose());
      glows.forEach((t) => t.dispose());
      windowBits.dispose();
      windowGlow.dispose();
      source.dispose();
      material.dispose();
      quad.geometry.dispose();
      renderer.dispose();
    },
  };
}
