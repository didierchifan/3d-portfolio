// PROTOTYPE — Wake. Axis: velocity → rings over time. The Codrops click ripple, emitted along the
// pointer's path instead of on click: a fast sweep leaves strong rings, a resting pointer leaves none.
const RIPPLES = 24;

export default {
  name: "Wake",
  controls: {
    wakeSpacing: { value: 44, min: 8, max: 160, step: 1, label: "spacing (px)" },
    wakeSpeed: { value: 260, min: 40, max: 900, step: 10, label: "ring speed (px/s)" },
    wakeWidth: { value: 48, min: 8, max: 180, step: 1, label: "ring width (px)" },
    wakeLife: { value: 1.1, min: 0.2, max: 4, step: 0.05, label: "life (s)" },
    wakeReach: { value: 170, min: 20, max: 700, step: 5, label: "reach (px)" },
    wakeFullAt: { value: 1400, min: 200, max: 5000, step: 50, label: "full at (px/s)" },
    wakeStrength: { value: 1, min: 0, max: 2, step: 0.01, label: "strength" },
  },
  uniforms: /* glsl */ `
#define RIPPLES ${RIPPLES}
uniform vec4  uRipples[RIPPLES]; // x, y (centred CSS px), birth (s), strength (0 = empty)
uniform float uRingSpeed;
uniform float uRingWidth;
uniform float uLife;
uniform float uReach;
`,
  glsl: /* glsl */ `
vec2 warp(vec2 p) { return p; }
float affect(float feed, vec2 q, vec2 frag) {
  for (int i = 0; i < RIPPLES; ++i) {
    vec4 r = uRipples[i];
    if (r.w <= 0.0) continue;
    float t = uClock - r.z;
    float d = distance(q, r.xy);
    float ring = exp(-pow((d - uRingSpeed * t) / uRingWidth, 2.0));
    float atten = exp(-t / uLife) * exp(-d / uReach);
    feed = max(feed, ring * atten * r.w);
  }
  return feed;
}
`,
  create({ uniforms, params, THREE }) {
    const slots = Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, 0, 0));
    Object.assign(uniforms, {
      uRipples: { value: slots },
      uRingSpeed: { value: 0 },
      uRingWidth: { value: 0 },
      uLife: { value: 1 },
      uReach: { value: 1 },
    });
    let next = 0;
    let travelled = 0;
    return {
      update(dt, p, clock) {
        if (p.inside) travelled += p.moved;
        else travelled = 0;
        if (p.inside && travelled >= params.wakeSpacing) {
          travelled = Math.min(travelled - params.wakeSpacing, params.wakeSpacing);
          const strength = Math.min(1, Math.max(0.2, p.speed / params.wakeFullAt)) * params.wakeStrength;
          slots[next].set(p.x, p.y, clock, strength);
          next = (next + 1) % RIPPLES;
        }
        // retire rings that have faded to nothing
        for (const s of slots) if (s.w > 0 && clock - s.z > params.wakeLife * 6) s.w = 0;
        uniforms.uRingSpeed.value = params.wakeSpeed;
        uniforms.uRingWidth.value = params.wakeWidth;
        uniforms.uLife.value = params.wakeLife;
        uniforms.uReach.value = params.wakeReach;
      },
    };
  },
};
