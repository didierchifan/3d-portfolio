// PROTOTYPE — Tiles. Axis: discrete, grid-snapped trail (dapan.es's board: the square under the
// pointer answers). The tile under the pointer fills solid; tiles it crossed dissolve back through
// the Bayer thresholds one level at a time.
export default {
  name: "Tiles",
  controls: {
    tileCells: { value: 2, min: 1, max: 6, step: 1, label: "tile (cells)" },
    tileBrush: { value: 0.6, min: 0, max: 3, step: 0.1, label: "brush (tiles)" },
    tileHold: { value: 120, min: 0, max: 1500, step: 10, label: "hold (ms)" },
    tileDecay: { value: 900, min: 100, max: 4000, step: 50, label: "dissolve (ms)" },
    tileFill: { value: 1, min: 0.2, max: 1.2, step: 0.01, label: "fill" },
  },
  uniforms: /* glsl */ `
uniform sampler2D uTiles;
uniform vec4  uTileGrid;   // half count x, y; texture size x, y
uniform float uTilePx;     // device px
uniform float uFill;
`,
  glsl: /* glsl */ `
vec2 warp(vec2 p) { return p; }
float affect(float feed, vec2 q, vec2 frag) {
  vec2 id = floor(frag / uTilePx) + uTileGrid.xy;
  float level = texture(uTiles, (id + 0.5) / uTileGrid.zw).r;
  return max(feed, level * uFill);
}
`,
  create({ uniforms, params, size, THREE }) {
    Object.assign(uniforms, {
      uTiles: { value: null },
      uTileGrid: { value: new THREE.Vector4(0, 0, 1, 1) },
      uTilePx: { value: 64 },
      uFill: { value: 1 },
    });

    let g = null; // { tilePx, hx, hy, gw, gh, levels, bytes, tex }
    const build = () => {
      const tilePx = 8 * size.pixel * params.tileCells;
      const hx = Math.ceil((size.w * size.dpr) / 2 / tilePx) + 1;
      const hy = Math.ceil((size.h * size.dpr) / 2 / tilePx) + 1;
      if (g && g.tilePx === tilePx && g.hx === hx && g.hy === hy) return;
      g?.tex.dispose();
      const gw = hx * 2, gh = hy * 2;
      const bytes = new Uint8Array(gw * gh);
      const tex = new THREE.DataTexture(bytes, gw, gh, THREE.RedFormat, THREE.UnsignedByteType);
      tex.minFilter = tex.magFilter = THREE.NearestFilter;
      tex.needsUpdate = true;
      g = { tilePx, hx, hy, gw, gh, levels: new Float32Array(gw * gh), bytes, tex };
      uniforms.uTiles.value = tex;
      uniforms.uTileGrid.value.set(hx, hy, gw, gh);
      uniforms.uTilePx.value = tilePx;
    };

    // A level above 1 is the hold: it reads as full until it has decayed under 1.
    const stamp = (x, y, peak) => {
      const ix = Math.floor(x / g.tilePx) + g.hx;
      const iy = Math.floor(y / g.tilePx) + g.hy;
      const r = params.tileBrush;
      const reach = Math.ceil(r);
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const tx = ix + dx, ty = iy + dy;
          if (tx < 0 || ty < 0 || tx >= g.gw || ty >= g.gh) continue;
          const d = Math.hypot(dx, dy);
          const v = d === 0 ? 1 : r > 0 ? Math.max(0, 1 - d / (r + 1)) : 0;
          if (v <= 0) continue;
          const i = ty * g.gw + tx;
          g.levels[i] = Math.max(g.levels[i], v * peak);
        }
      }
    };

    let last = null;
    return {
      update(dt, p) {
        build();
        const decay = params.tileDecay / 1000;
        const step = dt / decay;
        const { levels, bytes } = g;
        for (let i = 0; i < levels.length; i++) if (levels[i] > 0) levels[i] = Math.max(0, levels[i] - step);

        if (p.inside) {
          const peak = 1 + params.tileHold / 1000 / decay;
          const x = p.x * size.dpr, y = p.y * size.dpr;
          // walk the segment since last frame so a fast sweep leaves no gaps
          const [fx, fy] = last ?? [x, y];
          const n = Math.max(1, Math.ceil(Math.hypot(x - fx, y - fy) / (g.tilePx / 3)));
          for (let k = 1; k <= n; k++) stamp(fx + ((x - fx) * k) / n, fy + ((y - fy) * k) / n, peak);
          last = [x, y];
        } else last = null;

        for (let i = 0; i < levels.length; i++) bytes[i] = Math.min(1, levels[i]) * 255;
        g.tex.needsUpdate = true;
        uniforms.uFill.value = params.tileFill;
      },
      dispose() {
        g?.tex.dispose();
      },
    };
  },
};
