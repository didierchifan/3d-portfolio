import {
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { holdStage } from "./webgl-stage";

/** Paper sits inside the boards: inset from the fore-edge and from top and bottom. Match book.css. */
export const MARGIN_X = 0.024;
export const MARGIN_Y = 0.012;

const PI = Math.PI;
/** Stacking gap between leaves, in CSS pixels toward the camera. */
const GAP = 0.5;
const SEGMENTS = 64;

const LEAF_VERTEX = /* glsl */ `
uniform float uAngle;
uniform float uBend;
uniform vec2 uSize;
uniform float uZ;
varying vec2 vUv;
varying vec3 vNormal;

void main() {
  // The leaf turns about the spine (x = 0). A paper leaf bends into a circular arc: its direction starts at
  // uAngle at the spine and turns by uBend more by the fore-edge. Arc length is kept, so paper never stretches.
  float s = position.x * uSize.x;
  float k = uBend / uSize.x;
  float phi = uAngle + k * s;
  vec3 p;
  if (abs(uBend) < 1e-4) {
    p.x = s * cos(uAngle);
    p.z = s * sin(uAngle);
  } else {
    p.x = (sin(phi) - sin(uAngle)) / k;
    p.z = (cos(uAngle) - cos(phi)) / k;
  }
  p.y = position.y * uSize.y;
  p.z += uZ;
  vNormal = vec3(-sin(phi), 0.0, cos(phi));
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const LEAF_FRAGMENT = /* glsl */ `
uniform sampler2D uFront;
uniform sampler2D uBack;
// rgb: the page's color while its image loads; a: 1 once the image is ready.
uniform vec4 uFrontColor;
uniform vec4 uBackColor;
// x, y: the front or back face carries an endpaper inset on a board; z, w: it is the outside of a cover.
uniform vec4 uFace;
uniform vec2 uMargin;
uniform vec3 uBoard;
// The shadow a leaf in the air casts: x its edge (0 spine, 1 fore-edge), y strength, z softness.
uniform vec4 uShadow;
varying vec2 vUv;
varying vec3 vNormal;

void main() {
  bool front = gl_FrontFacing;
  // 0 at the spine, 1 at the fore-edge, on either face.
  float s = vUv.x;
  float inset = front ? uFace.x : uFace.y;
  float outer = front ? uFace.z : uFace.w;

  vec2 local = vUv;
  if (inset > 0.5) local = vec2(s / (1.0 - uMargin.x), (vUv.y - uMargin.y) / (1.0 - 2.0 * uMargin.y));
  // A back face is seen from behind, so its image runs from the fore-edge to the spine.
  vec2 imageUv = vec2(front ? local.x : 1.0 - local.x, local.y);
  vec3 frontImage = texture2D(uFront, imageUv).rgb;
  vec3 backImage = texture2D(uBack, imageUv).rgb;
  vec4 info = front ? uFrontColor : uBackColor;
  vec3 color = mix(info.rgb, front ? frontImage : backImage, info.a);

  // Past the endpaper, the board's cover turns in around its edges.
  if (inset > 0.5 && (local.x > 1.0 || local.y < 0.0 || local.y > 1.0)) color = uBoard;

  // The gutter darkens where the pages curve into the binding.
  float gutter = 0.15 * exp(-s * 34.0) + 0.06 * exp(-s * 7.0);
  // A hardcover's outside: the rounded spine edge and the hinge groove pressed in beside it.
  float groove = 1.0 - smoothstep(0.0, 0.006, abs(s - 0.045));
  float ridge = 1.0 - smoothstep(0.0, 0.012, abs(s - 0.058));
  float edge = smoothstep(0.994, 1.0, s);
  color *= 1.0 - mix(gutter, 0.24 * groove + 0.2 * exp(-s * 70.0), outer);
  color += outer * (0.05 * ridge + 0.06 * edge);

  // Shadow from a leaf in the air.
  color *= 1.0 - uShadow.y * (1.0 - smoothstep(uShadow.x, uShadow.x + uShadow.z, s));

  // Light from the upper left, scaled so a leaf lying flat shows its image unchanged. Paper lets light
  // through and the room fills the rest, so a page turned away greys rather than goes dark.
  vec3 light = normalize(vec3(-0.22, 0.3, 1.0));
  vec3 n = normalize(front ? vNormal : -vNormal);
  float lambert = clamp(dot(n, light) / light.z, 0.0, 1.1);
  color *= mix(1.0, lambert, 0.42);

  gl_FragColor = vec4(color, 1.0);
}
`;

const SHADOW_VERTEX = /* glsl */ `
uniform vec4 uBox;
uniform float uSoft;
varying vec2 vPos;

void main() {
  vec2 p = mix(uBox.xz - uSoft * 2.5, uBox.yw + uSoft * 2.5, uv);
  vPos = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, -1.0, 1.0);
}
`;

const SHADOW_FRAGMENT = /* glsl */ `
uniform vec4 uBox;
uniform float uSoft;
uniform float uStrength;
varying vec2 vPos;

void main() {
  vec2 center = vec2(uBox.x + uBox.y, uBox.z + uBox.w) * 0.5;
  vec2 extent = vec2(uBox.y - uBox.x, uBox.w - uBox.z) * 0.5;
  vec2 d = abs(vPos - center) - extent;
  float dist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float alpha = uStrength * (1.0 - smoothstep(-uSoft, uSoft * 1.5, dist));
  // Premultiplied black.
  gl_FragColor = vec4(0.0, 0.0, 0.0, alpha);
}
`;

/** The page's own sRGB values: the shaders write them unconverted, like the images they stand in for. */
const rgb = (hex) => {
  const n = parseInt(hex.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * Draws a `pageTurn` book on the shared stage with bending paper, light, and cast shadows. The DOM book
 * stays the page: it keeps the images, the alt text, the input, and the state; this only draws it.
 * `pages` (the DOM book's visual layer) turns transparent once the faces on show have drawn, and returns
 * on revert, on a lost context, or after a failed frame.
 */
export function webglBook(turn, { stage: stageEl, book: bookEl, pages: pagesEl, board, colors }) {
  // Line drawings need the pixels: allow 2x on phones too. The stage is small there, and maxPixels caps large screens.
  const hold = holdStage({ maxDpr: 2 });
  const view = { webgl: !!hold, live: () => live, revert() {} };
  let live = false;
  if (!hold) return view;

  const { stage } = hold;
  const count = turn.count;
  const opacity = [pagesEl.style.getPropertyValue("opacity"), pagesEl.style.getPropertyPriority("opacity")];
  const showDom = () => {
    if (opacity[0]) pagesEl.style.setProperty("opacity", opacity[0], opacity[1]);
    else pagesEl.style.removeProperty("opacity");
  };

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 1, 10000);
  const group = new Group();
  scene.add(group);

  const geometry = new PlaneGeometry(1, 1, SEGMENTS, 1);
  geometry.translate(0.5, 0, 0);
  const blank = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  blank.needsUpdate = true;
  const boardColor = new Vector3(...rgb(board));
  const anisotropy = Math.min(8, stage.renderer.capabilities.getMaxAnisotropy());

  const meshes = turn.faces.map((_, i) => {
    const [fr, fg, fb] = rgb(colors[i][0]);
    const [br, bg, bb] = rgb(colors[i][1]);
    const material = new ShaderMaterial({
      vertexShader: LEAF_VERTEX,
      fragmentShader: LEAF_FRAGMENT,
      side: DoubleSide,
      uniforms: {
        uAngle: { value: 0 },
        uBend: { value: 0 },
        uSize: { value: new Vector2(1, 1) },
        uZ: { value: 0 },
        uFront: { value: blank },
        uBack: { value: blank },
        uFrontColor: { value: new Vector4(fr, fg, fb, 0) },
        uBackColor: { value: new Vector4(br, bg, bb, 0) },
        uFace: {
          value: new Vector4(i === count - 1 ? 1 : 0, i === 0 ? 1 : 0, i === 0 ? 1 : 0, i === count - 1 ? 1 : 0),
        },
        uMargin: { value: new Vector2(MARGIN_X, MARGIN_Y) },
        uBoard: { value: boardColor },
        uShadow: { value: new Vector4(0, 0, 1, 0) },
      },
    });
    const mesh = new Mesh(geometry, material);
    // The vertex shader moves every vertex, so the geometry's bounds mean nothing.
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });

  const shadowGeometry = new PlaneGeometry(1, 1, 1, 1);
  const shadowMaterial = new ShaderMaterial({
    vertexShader: SHADOW_VERTEX,
    fragmentShader: SHADOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: { uBox: { value: new Vector4() }, uSoft: { value: 20 }, uStrength: { value: 0.3 } },
  });
  const dropShadow = new Mesh(shadowGeometry, shadowMaterial);
  dropShadow.frustumCulled = false;
  dropShadow.renderOrder = -1;
  group.add(dropShadow);

  /** key: leaf * 2 + side → { state: "loading" | "ready" | "failed", texture, src, stop } */
  const textures = new Map();
  let textureVersion = 0;
  const textureFor = (i, side) => {
    const key = i * 2 + side;
    const existing = textures.get(key);
    if (existing) return existing;
    const stop = new AbortController();
    const entry = { state: "loading", texture: null, src: "", stop };
    textures.set(key, entry);
    const img = turn.faces[i][side]?.querySelector("img");
    const current = () => !disposed && textures.get(key) === entry;
    const settle = (state, texture = null) => {
      if (!current()) {
        texture?.dispose();
        return;
      }
      const previous = entry.texture;
      entry.state = state;
      entry.texture = texture ?? previous;
      if (texture && previous) previous.dispose();
      textureVersion++;
      stage.invalidate();
    };
    if (!img) {
      entry.state = "failed";
      return entry;
    }
    // Runs for the first load and again whenever srcset picks another file, such as after a rotation.
    const load = () => {
      const src = img.currentSrc || img.src;
      if (!img.naturalWidth) return settle("failed");
      if (src === entry.src) return;
      entry.src = src;
      // A srcset image reports its size in CSS pixels, not the file's, which would size the texture
      // wrongly. Decode the chosen file on its own (a cache hit), off the main thread before the upload.
      const source = new Image();
      source.decoding = "async";
      source.src = src;
      source.decode().then(
        () => {
          if (!current() || entry.src !== src) return;
          const texture = new Texture(source);
          texture.generateMipmaps = true;
          texture.minFilter = LinearMipmapLinearFilter;
          texture.magFilter = LinearFilter;
          texture.anisotropy = anisotropy;
          texture.needsUpdate = true;
          if (!stage.lost()) stage.renderer.initTexture(texture);
          settle("ready", texture);
        },
        () => entry.state === "loading" && settle("failed"),
      );
    };
    // Eviction and dispose abort `stop`, which removes these.
    img.addEventListener("load", load, { signal: stop.signal });
    img.addEventListener("error", () => entry.state === "loading" && settle("failed"), { signal: stop.signal });
    if (img.complete && img.currentSrc) load();
    return entry;
  };
  const evict = (i) => {
    for (const side of [0, 1]) {
      const entry = textures.get(i * 2 + side);
      if (!entry) continue;
      entry.stop.abort();
      entry.texture?.dispose();
      textures.delete(i * 2 + side);
    }
  };
  const settled = (i, side) => textureFor(i, side).state !== "loading";

  let disposed = false;
  let active = false;
  let lastKey = "";
  let stageBox;
  let bookBox;
  let drewThisFrame = false;

  const layer = {
    update() {
      if (disposed) return false;
      stageBox = stageEl.getBoundingClientRect();
      bookBox = bookEl.getBoundingClientRect();
      for (let i = 0; i < count; i++) {
        if (turn.near(i)) {
          textureFor(i, 0);
          textureFor(i, 1);
        } else if (!turn.near(i, 3)) evict(i);
      }
      const key = [
        stageBox.left, stageBox.top, stageBox.width, stageBox.height,
        bookBox.left, bookBox.top, bookBox.width, bookBox.height,
        turn.version, textureVersion, stage.width, stage.height, stage.dpr,
      ].join();
      if (key === lastKey) return false;
      lastKey = key;
      return true;
    },

    render(renderer) {
      drewThisFrame = false;
      if (!bookBox || bookBox.width < 1 || bookBox.height < 1) return;
      const { angles, flex, turned } = turn;
      // Hand over from the DOM only once the faces on show can draw their images.
      if (!live) {
        const ready =
          (turned >= count || settled(turned, 0)) &&
          (turned <= 0 || settled(turned - 1, 1)) &&
          angles.every((_, i) => !turn.moving(i) || (settled(i, 0) && settled(i, 1)));
        if (!ready) return;
      }

      const boardW = bookBox.width / 2;
      const boardH = bookBox.height;
      const paperW = boardW * (1 - MARGIN_X);
      const paperH = boardH * (1 - 2 * MARGIN_Y);

      // The viewport is the stage's box, grown so a page lifting toward the camera is not cut off.
      const grow = { x: bookBox.width * 0.06, y: boardH * 0.24 };
      const vx = stageBox.left - grow.x;
      const vy = stageBox.top - grow.y;
      const vw = stageBox.width + grow.x * 2;
      const vh = stageBox.height + grow.y * 2;
      const fromBottom = stage.height - (vy + vh);
      const sx = Math.max(0, vx);
      const sy = Math.max(0, fromBottom);
      const sw = Math.min(stage.width, vx + vw) - sx;
      const sh = Math.min(stage.height, fromBottom + vh) - sy;
      if (sw <= 0 || sh <= 0) return;

      // A camera whose z = 0 plane maps one unit to one CSS pixel, at the DOM book's perspective.
      const distance = turn.perspective;
      camera.fov = (2 * Math.atan(vh / 2 / distance) * 180) / PI;
      camera.aspect = vw / vh;
      camera.near = distance * 0.2;
      camera.far = distance * 2;
      camera.position.set(0, 0, distance);
      camera.updateProjectionMatrix();
      group.position.set(bookBox.left + boardW - (vx + vw / 2), vy + vh / 2 - (bookBox.top + boardH / 2), 0);

      // The highest leaf in the air casts its shadow on the pages under it.
      let caster = -1;
      let casterLift = 0;
      for (let i = 0; i < count; i++) {
        if (!turn.moving(i)) continue;
        const lift = Math.sin(angles[i]);
        if (lift > casterLift) {
          casterLift = lift;
          caster = i;
        }
      }
      let edgeX = 0;
      let edgeZ = 0;
      if (caster >= 0) {
        const a = angles[caster];
        const width = turn.isBoard(caster) ? boardW : paperW;
        const bend = turn.isBoard(caster) ? 0 : flex[caster] * Math.sin(a);
        if (Math.abs(bend) < 1e-4) {
          edgeX = width * Math.cos(a);
          edgeZ = width * Math.sin(a);
        } else {
          const k = bend / width;
          edgeX = (Math.sin(a + bend) - Math.sin(a)) / k;
          edgeZ = (Math.cos(a) - Math.cos(a + bend)) / k;
        }
      }

      for (let i = 0; i < count; i++) {
        const mesh = meshes[i];
        mesh.visible = turn.near(i);
        if (!mesh.visible) continue;
        const u = mesh.material.uniforms;
        const a = angles[i];
        const board = turn.isBoard(i);
        const width = board ? boardW : paperW;
        u.uAngle.value = a;
        u.uBend.value = board ? 0 : flex[i] * Math.sin(a);
        u.uSize.value.set(width, board ? boardH : paperH);
        const t = a / PI;
        u.uZ.value = GAP * ((count - i) * (1 - t) + (i + 1) * t);
        const front = textureFor(i, 0);
        const back = textureFor(i, 1);
        u.uFront.value = front.texture ?? blank;
        u.uBack.value = back.texture ?? blank;
        u.uFrontColor.value.w = front.texture ? 1 : 0;
        u.uBackColor.value.w = back.texture ? 1 : 0;
        if (caster >= 0 && !turn.moving(i)) {
          const right = a < PI / 2;
          const height = Math.min(1, edgeZ / width);
          // Close to the page the shadow is dark and sharp; a leaf standing up casts a wide, faint one.
          const strength = 0.36 * Math.min(1, casterLift * 5) * (1 - 0.6 * height);
          u.uShadow.value.set(((right ? 1 : -1) * edgeX) / width, strength, 0.035 + 0.6 * height, 0);
        } else u.uShadow.value.set(0, 0, 1, 0);
      }

      // The book's shadow on the page, under the boards' footprint: a cover in the air reaches only as far
      // as it lies over the table.
      const left = Math.min(0, boardW * Math.cos(angles[0]));
      const right = Math.max(0, boardW * Math.cos(angles[count - 1]));
      const drop = boardH * 0.014;
      shadowMaterial.uniforms.uBox.value.set(left, right, -boardH / 2 - drop, boardH / 2 - drop);
      shadowMaterial.uniforms.uSoft.value = boardW * 0.04;
      shadowMaterial.uniforms.uStrength.value = 0.32;

      renderer.setViewport(vx, fromBottom, vw, vh);
      renderer.setScissor(sx, sy, sw, sh);
      renderer.setScissorTest(true);
      renderer.clearDepth();
      renderer.render(scene, camera);
      drewThisFrame = true;
    },

    rendered() {
      if (live || !drewThisFrame) return;
      live = true;
      pagesEl.style.setProperty("opacity", "0");
    },

    lost() {
      live = false;
      lastKey = "";
      showDom();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      meshes.forEach((mesh) => mesh.material.dispose());
      geometry.dispose();
      shadowGeometry.dispose();
      shadowMaterial.dispose();
      textures.forEach((entry) => {
        entry.stop.abort();
        entry.texture?.dispose();
      });
      textures.clear();
      blank.dispose();
      live = false;
      showDom();
    },
  };

  let remove;
  try {
    remove = stage.add(layer);
  } catch (error) {
    layer.dispose();
    hold.release();
    console.error(error);
    view.webgl = false;
    return view;
  }

  // Draw a little before the book enters the viewport; stop once it is well clear.
  const observer = new IntersectionObserver(
    (entries) => {
      active = entries[entries.length - 1]?.isIntersecting ?? false;
      lastKey = "";
      stage.setActive(layer, active);
    },
    { rootMargin: "25%" },
  );
  observer.observe(stageEl);

  let reverted = false;
  view.revert = () => {
    if (reverted) return;
    reverted = true;
    observer.disconnect();
    remove();
    hold.release();
    showDom();
  };
  return view;
}
