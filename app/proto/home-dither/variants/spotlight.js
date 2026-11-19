// PROTOTYPE — Spotlight. Axis: position → light. A soft disc follows the pointer with a little lag;
// the field fills in under it and dims a touch everywhere else, so the visitor carries the light.
import { approach } from "../core";

export default {
  name: "Spotlight",
  controls: {
    spotRadius: { value: 240, min: 40, max: 700, step: 1, label: "radius (px)" },
    spotSoft: { value: 0.7, min: 0, max: 1, step: 0.01, label: "softness" },
    spotIntensity: { value: 0.6, min: 0, max: 1.5, step: 0.01, label: "intensity" },
    spotDim: { value: 0.12, min: 0, max: 0.6, step: 0.01, label: "dim outside" },
    spotLag: { value: 140, min: 0, max: 800, step: 10, label: "lag (ms)" },
    spotFade: { value: 350, min: 0, max: 1500, step: 10, label: "fade (ms)" },
  },
  uniforms: /* glsl */ `
uniform vec2  uPtr;        // eased pointer, centred CSS px
uniform float uPresence;   // 0..1
uniform float uRadius;
uniform float uSoft;
uniform float uIntensity;
uniform float uDim;
`,
  glsl: /* glsl */ `
vec2 warp(vec2 p) { return p; }
float affect(float feed, vec2 q, vec2 frag) {
  float light = 1.0 - smoothstep(uRadius * (1.0 - uSoft), uRadius, distance(q, uPtr));
  light *= uPresence;
  return feed - uDim * uPresence * (1.0 - light) + light * uIntensity;
}
`,
  create({ uniforms, params, THREE }) {
    Object.assign(uniforms, {
      uPtr: { value: new THREE.Vector2() },
      uPresence: { value: 0 },
      uRadius: { value: 0 },
      uSoft: { value: 0 },
      uIntensity: { value: 0 },
      uDim: { value: 0 },
    });
    const ptr = uniforms.uPtr.value;
    return {
      update(dt, p) {
        const u = uniforms;
        const fade = params.spotFade > 0 ? 3000 / params.spotFade : Infinity;
        u.uPresence.value = approach(u.uPresence.value, p.inside ? 1 : 0, fade, dt);
        // While hidden the light jumps straight to the pointer, so it never sweeps in from the last exit.
        if (u.uPresence.value < 0.02 || params.spotLag === 0) ptr.set(p.x, p.y);
        else {
          const rate = 3000 / params.spotLag;
          ptr.set(approach(ptr.x, p.x, rate, dt), approach(ptr.y, p.y, rate, dt));
        }
        u.uRadius.value = params.spotRadius;
        u.uSoft.value = params.spotSoft;
        u.uIntensity.value = params.spotIntensity;
        u.uDim.value = params.spotDim;
      },
      /** Where the light is (centred CSS px, y up), for the page: the axis lights the eras inside it. */
      light: () => ({ x: ptr.x, y: ptr.y, r: params.spotRadius, presence: uniforms.uPresence.value }),
    };
  },
};
