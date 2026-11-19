// PROTOTYPE — Lens. Axis: scale, not brightness. The grid magnifies around the pointer, so the dots
// (and their shapes) grow under it as if under glass; the field itself barely changes.
import { approach } from "../core";

export default {
  name: "Lens",
  controls: {
    lensRadius: { value: 220, min: 60, max: 700, step: 1, label: "radius (px)" },
    lensZoom: { value: 2.6, min: 1, max: 6, step: 0.05, label: "magnify" },
    lensLift: { value: 0.12, min: -0.5, max: 0.8, step: 0.01, label: "brighten" },
    lensLag: { value: 90, min: 0, max: 800, step: 10, label: "lag (ms)" },
    lensFade: { value: 300, min: 0, max: 1500, step: 10, label: "fade (ms)" },
  },
  uniforms: /* glsl */ `
uniform vec2  uPtr;        // eased pointer, centred CSS px
uniform float uPresence;
uniform float uLensR;
uniform float uZoom;
uniform float uLift;
`,
  glsl: /* glsl */ `
float gLens = 0.0;
// r' = r / m(r) with m falling smoothly from uZoom to 1: always increasing in r, so space never folds.
vec2 warp(vec2 p) {
  vec2 c = uPtr * uDpr;
  vec2 d = p - c;
  gLens = (1.0 - smoothstep(0.0, uLensR * uDpr, length(d))) * uPresence;
  return c + d / (1.0 + (uZoom - 1.0) * gLens);
}
float affect(float feed, vec2 q, vec2 frag) { return feed + gLens * uLift; }
`,
  create({ uniforms, params, THREE }) {
    Object.assign(uniforms, {
      uPtr: { value: new THREE.Vector2() },
      uPresence: { value: 0 },
      uLensR: { value: 0 },
      uZoom: { value: 1 },
      uLift: { value: 0 },
    });
    const ptr = uniforms.uPtr.value;
    return {
      update(dt, p) {
        const u = uniforms;
        const fade = params.lensFade > 0 ? 3000 / params.lensFade : Infinity;
        u.uPresence.value = approach(u.uPresence.value, p.inside ? 1 : 0, fade, dt);
        if (u.uPresence.value < 0.02 || params.lensLag === 0) ptr.set(p.x, p.y);
        else {
          const rate = 3000 / params.lensLag;
          ptr.set(approach(ptr.x, p.x, rate, dt), approach(ptr.y, p.y, rate, dt));
        }
        u.uLensR.value = params.lensRadius;
        u.uZoom.value = params.lensZoom;
        u.uLift.value = params.lensLift;
      },
    };
  },
};
