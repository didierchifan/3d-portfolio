import gsap from "gsap";
import { WebGLRenderer } from "three";
import { prefersReducedMotion } from "./page-turn";

/**
 * One renderer and one fixed canvas per document, ported from animaxxing-webgl's stage to three.js, which
 * this project already ships. Layers attach and detach; the canvas exists only while something holds it.
 * The stage caps pixel density, draws only when a layer reports a change, sleeps when no layer is on
 * screen or the tab is hidden, and hands every layer back to the DOM when the GPU context is lost.
 * three.js restores a lost context itself, so the stage only re-shows the DOM and redraws after it.
 *
 * Without WebGL2, or with reduced motion, `holdStage` returns null and nothing is created.
 *
 * A layer: {
 *   update(stage): boolean   // syncs to the DOM; true when it needs drawing this frame
 *   render(renderer, stage)  // draws into its own viewport
 *   rendered?()              // after a drawn frame
 *   lost()                   // the context died: show the DOM
 *   dispose()                // frees GPU resources and shows the DOM
 * }
 */

let shared;
let unsupported = false;

export function holdStage(options = {}) {
  if (typeof window === "undefined" || unsupported || prefersReducedMotion()) return null;
  if (!shared) {
    const created = createStage(options);
    if (!created) {
      unsupported = true;
      return null;
    }
    shared = { ...created, holds: 0 };
  }
  const entry = shared;
  entry.holds++;
  let released = false;
  return {
    stage: entry.stage,
    release() {
      if (released) return;
      released = true;
      if (--entry.holds > 0 || shared !== entry) return;
      shared = undefined;
      entry.destroy();
    },
  };
}

function createStage({ maxDpr = window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2, maxPixels = 4_000_000, zIndex = 5 }) {
  const canvas = document.createElement("canvas");
  let renderer;
  try {
    // three r163 needs WebGL2 and throws without it.
    renderer = new WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);

  const layers = new Map();
  let ticking = false;
  let lost = false;
  let broken = false;
  let needsClear = true;

  canvas.setAttribute("aria-hidden", "true");
  canvas.setAttribute("data-webgl-stage", "");
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100%", height: "100%", pointerEvents: "none", zIndex: String(zIndex) });

  const anyActive = () => [...layers.values()].some(Boolean);

  const stage = {
    canvas,
    renderer,
    width: 0,
    height: 0,
    dpr: 1,
    add(layer) {
      if (broken) throw new Error("the WebGL stage stopped after a failed frame");
      layers.set(layer, false);
      let removed = false;
      return () => {
        if (removed) return;
        removed = true;
        if (!layers.delete(layer)) return;
        layer.dispose();
        // Clear its pixels now; a sleeping stage would otherwise keep them.
        needsClear = true;
        if (!lost) frame();
        if (!anyActive()) sleep();
      };
    },
    setActive(layer, active) {
      if (!layers.has(layer) || layers.get(layer) === active) return;
      layers.set(layer, active);
      needsClear = true;
      if (active) wake();
      else if (!ticking) frame();
    },
    /** Asks for a frame, such as when a texture arrives. */
    invalidate() {
      needsClear = true;
      wake();
    },
    lost: () => lost,
  };

  const resize = (force = false) => {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr, Math.sqrt(maxPixels / Math.max(1, width * height)));
    if (!force && width === stage.width && height === stage.height && dpr === stage.dpr) return;
    Object.assign(stage, { width, height, dpr });
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    needsClear = true;
  };

  const frame = () => {
    if (lost || broken) return;
    try {
      let draw = needsClear;
      layers.forEach((active, layer) => {
        if (active && layer.update(stage)) draw = true;
      });
      if (!draw) return;
      needsClear = false;
      renderer.setScissorTest(false);
      renderer.clear(true, true, false);
      layers.forEach((active, layer) => active && layer.render(renderer, stage));
      layers.forEach((active, layer) => active && layer.rendered?.());
    } catch (error) {
      // Hand every book back to the DOM rather than throw inside GSAP's ticker each frame.
      broken = true;
      sleep();
      layers.forEach((_, layer) => layer.dispose());
      canvas.style.display = "none";
      console.error(error);
    }
  };
  const tick = () => {
    frame();
    if (!anyActive()) sleep();
  };
  const wake = () => {
    if (ticking || lost || broken || document.hidden || !anyActive()) return;
    ticking = true;
    gsap.ticker.add(tick);
  };
  const sleep = () => {
    if (!ticking) return;
    ticking = false;
    gsap.ticker.remove(tick);
  };

  const onResize = () => resize();
  let ratioQuery;
  const onRatio = () => {
    ratioQuery?.removeEventListener("change", onRatio);
    ratioQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    ratioQuery.addEventListener("change", onRatio);
    resize();
  };
  const onVisibility = () => (document.hidden ? sleep() : wake());
  // three.js prevents the default itself, so the browser will restore the context.
  const onLost = () => {
    lost = true;
    sleep();
    layers.forEach((_, layer) => layer.lost());
  };
  const onRestored = () => {
    if (broken) return;
    lost = false;
    resize(true);
    wake();
  };

  document.body.append(canvas);
  resize(true);
  window.addEventListener("resize", onResize);
  onRatio();
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  const destroy = () => {
    sleep();
    window.removeEventListener("resize", onResize);
    ratioQuery?.removeEventListener("change", onRatio);
    document.removeEventListener("visibilitychange", onVisibility);
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
    layers.forEach((_, layer) => layer.dispose());
    layers.clear();
    renderer.dispose();
    // Free the GPU context now rather than at garbage collection.
    if (!lost) renderer.forceContextLoss();
    canvas.remove();
  };

  return { stage, destroy };
}
