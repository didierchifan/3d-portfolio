/**
 * The two materials that carry the deck's motion in their shaders.
 *
 * The platter rim doesn't turn as a mesh: its dots are drawn where the platter's angle puts them, smeared
 * by how far the platter turns in a frame (room light), and, in the strobe light's patch, where the strobe
 * shows them (calculated in strobe.ts). So a platter on speed shows a still row next to the power knob and
 * a blurred band everywhere else, as a real one does.
 *
 * The vinyl's grooves are a sheen: anisotropic highlights along the groove, glossier where the groove is
 * smooth (lead-in edge, run-out, locked groove), and modulated by how loud the music is at each radius.
 */

import * as THREE from "three";
import { DISC } from "../engine/groove.ts";
import { MK7 } from "./mk7.ts";
import { STROBE_ROWS } from "./strobe.ts";

const glslFloat = (v: number) => (Number.isInteger(v) ? `${v}.0` : String(v));
const vec4 = (values: number[]) => `vec4(${values.map(glslFloat).join(", ")})`;

export type RimUniforms = {
  /** Platter angle, wrapped to [0, 2π). */
  uThetaP: THREE.IUniform<number>;
  /** How far the platter turned during this frame, rad: the room-lit smear. */
  uBlur: THREE.IUniform<number>;
  /** Strobe light, 0 (off) … 1. */
  uStrobe: THREE.IUniform<number>;
  /** Where each row seems to be under the strobe, rad. */
  uPhase: THREE.IUniform<THREE.Vector4>;
  /** How far each row seemed to move this frame, rad. */
  uStrobeBlur: THREE.IUniform<THREE.Vector4>;
  /** The strobe light's direction from the spindle, atan2(z, x). */
  uLight: THREE.IUniform<number>;
};

const RIM_HEAD = /* glsl */ `
varying vec3 vRim;
uniform float uThetaP;
uniform float uBlur;
uniform float uStrobe;
uniform vec4 uPhase;
uniform vec4 uStrobeBlur;
uniform float uLight;
const vec4 ROW_R = ${vec4(STROBE_ROWS.map((r) => r.radius))};
const vec4 ROW_N = ${vec4(STROBE_ROWS.map((r) => r.dots))};
const vec4 ROW_S = ${vec4(STROBE_ROWS.map((r) => r.size))};

// One row's dots at angle a (rad, in the platter's frame), smeared along the row by 'smear' rad:
// capsules for a short smear, the row's average coverage once the smear passes a dot spacing.
float rimDot(float a, float r, float R, float N, float size, float smear, float aa) {
  float y = r - R;
  if (abs(y) > size + aa) return 0.0;
  float spacing = 6.28318530718 / N;
  float sp = spacing * R;
  float x = (fract(a / spacing) - 0.5) * sp;
  float h = 0.5 * smear * R;
  float sum = 0.0;
  for (int k = -1; k <= 1; k++) {
    float dx = max(abs(x + float(k) * sp) - h, 0.0);
    sum += 1.0 - smoothstep(size - aa, size + aa, length(vec2(dx, y)));
  }
  float m = min(sum * size / (size + h), 1.0);
  float chord = 2.0 * sqrt(max(size * size - y * y, 0.0)) / sp;
  return mix(m, chord, smoothstep(0.6, 1.6, 2.0 * h / sp));
}
`;

const RIM_COLOR = /* glsl */ `
float rimR = length(vRim.xz);
float rimA = atan(vRim.z, vRim.x);
float rimAa = max(fwidth(rimR) * 0.75, 0.04);
float dLight = rimA - uLight;
dLight -= 6.28318530718 * floor(dLight / 6.28318530718 + 0.5);
float glow = exp(-dLight * dLight / (2.0 * 0.2 * 0.2)) * uStrobe;
float room = 0.0;
float lit = 0.0;
for (int i = 0; i < 4; i++) {
  room = max(room, rimDot(rimA - uThetaP, rimR, ROW_R[i], ROW_N[i], ROW_S[i], uBlur, rimAa));
  if (glow > 0.002) lit = max(lit, rimDot(rimA - uPhase[i], rimR, ROW_R[i], ROW_N[i], ROW_S[i], uStrobeBlur[i], rimAa));
}
float ringIn = smoothstep(${glslFloat(MK7.platter.rimInner - 0.7)}, ${glslFloat(MK7.platter.rimInner - 0.4)}, rimR)
  * (1.0 - smoothstep(${glslFloat(MK7.platter.rimInner + 0.7)}, ${glslFloat(MK7.platter.rimInner + 1.0)}, rimR));
float ringOut = smoothstep(${glslFloat(MK7.platter.rimOuter - 0.9)}, ${glslFloat(MK7.platter.rimOuter - 0.6)}, rimR);
float ring = max(ringIn, ringOut);
float rimMetal = max(ring, room * 0.9);
float rimRough = mix(0.34, 0.16, ring);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8), rimMetal);
vec3 rimGlow = vec3(1.0, 0.055, 0.03) * (lit * glow * 2.4 + glow * 0.09);
`;

export function rimMaterial(): { material: THREE.MeshStandardMaterial; uniforms: RimUniforms } {
  const uniforms: RimUniforms = {
    uThetaP: { value: 0 },
    uBlur: { value: 0 },
    uStrobe: { value: 0 },
    uPhase: { value: new THREE.Vector4() },
    uStrobeBlur: { value: new THREE.Vector4() },
    uLight: { value: 0 },
  };
  const material = new THREE.MeshStandardMaterial({ color: 0x0d0d0e, metalness: 0.5, roughness: 0.45 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRim;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRim = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${RIM_HEAD}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${RIM_COLOR}`)
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, rimRough, rimMetal);"
      )
      .replace(
        "#include <metalnessmap_fragment>",
        "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1.0, rimMetal);"
      )
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += rimGlow;");
  };
  material.customProgramCacheKey = () => "dj-platter-rim";
  return { material, uniforms };
}

export type VinylUniforms = { uGroove: THREE.IUniform<THREE.Texture | null> };

const VINYL_HEAD = /* glsl */ `
varying vec2 vDisc;
uniform sampler2D uGroove;
`;

const VINYL_ROUGH = /* glsl */ `
float discR = length(vDisc);
vec4 groove = texture2D(uGroove, vec2((discR - ${glslFloat(DISC.label)}) / ${glslFloat(DISC.edge - DISC.label)}, 0.5));
// smooth vinyl is glossy; a loud groove is wider and scatters more light
roughnessFactor = mix(0.12, 0.3 + groove.r * 0.22, groove.g);
`;

const VINYL_COLOR = /* glsl */ `
float discR0 = length(vDisc);
vec4 groove0 = texture2D(uGroove, vec2((discR0 - ${glslFloat(DISC.label)}) / ${glslFloat(DISC.edge - DISC.label)}, 0.5));
diffuseColor.rgb *= mix(1.0, 1.25 - groove0.r * 0.5, groove0.g);
`;

/** The record's playing surface (a RingGeometry, flat in its XY plane, in mm). */
export function vinylMaterial(direction: THREE.Texture): { material: THREE.MeshPhysicalMaterial; uniforms: VinylUniforms } {
  const uniforms: VinylUniforms = { uGroove: { value: null } };
  const material = new THREE.MeshPhysicalMaterial({
    color: 0x0b0b0c,
    roughness: 0.3,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.22,
    anisotropy: 0.85,
    anisotropyMap: direction,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vDisc;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDisc = position.xy;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${VINYL_HEAD}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${VINYL_COLOR}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${VINYL_ROUGH}`);
  };
  material.customProgramCacheKey = () => "dj-vinyl";
  return { material, uniforms };
}
