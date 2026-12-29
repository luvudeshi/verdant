// Shader patches layered onto Three.js physically-based materials.
// All growth, phenology (leaf-out, autumn colour, leaf fall, blossom, fruiting)
// and wind happen on the GPU, driven by a handful of shared uniforms, so a
// forest of a quarter-million leaves animates through the seasons at 60 fps.
import * as THREE from 'three';
import { SPECIES } from '../data/species.js';

export const U = {
  uTime: { value: 0 },        // simulation time in years (fraction = time of year)
  uClock: { value: 0 },       // wall-clock seconds, for wind
  uLeafOut: { value: 0.25 },
  uLeafFall: { value: 0.8 },
  uGrowDur: { value: 0.16 },
  uWind: { value: 1 },
  uUnder: { value: 0 },       // 0 = above ground, 1 = underground view
  uSnow: { value: 0 },
  uOverlay: { value: 0 },
  uDaylight: { value: 1 },
  uLightMap: { value: null },
  uNoise: { value: null },
  uBark: { value: SPECIES.map(s => new THREE.Color(s.bark)) },
  uHover: { value: new THREE.Vector3(0, -999, 0) }
};

const COMMON = /* glsl */`
uniform float uTime, uClock, uLeafOut, uLeafFall, uGrowDur, uWind, uUnder, uSnow, uDaylight;
float vgSince() { return fract(fract(uTime) - uLeafOut); }
float vgSeason() { float s = fract(uLeafFall - uLeafOut); return s < 0.02 ? 0.92 : s; }
vec3 vgWind(vec3 wp) {
  float h = max(wp.y, 0.0);
  float k = h * h * 0.0012 * uWind;
  float ph = uClock * 1.15 + wp.x * 0.13 + wp.z * 0.09;
  wp.x += (sin(ph) + 0.35 * sin(ph * 2.7 + 1.3) + 0.5) * k;
  wp.z += (cos(ph * 0.83) * 0.6) * k;
  return wp;
}
`;

const GROW = /* glsl */`
attribute vec4 aGrow;
vec3 vgDeform(vec3 wp) {
  float tg = aGrow.w + uLeafOut;
  float g = clamp((uTime - tg) / uGrowDur, 0.0, 1.0);
  g = g * g * (3.0 - 2.0 * g);
  wp = aGrow.xyz + (wp - aGrow.xyz) * g;
  return vgWind(wp);
}
`;
const NOGROW = /* glsl */`vec3 vgDeform(vec3 wp) { return vgWind(wp); }`;

function projectChunk() {
  return THREE.ShaderChunk.project_vertex.replace(
    'mvPosition = modelViewMatrix * mvPosition;',
    'mvPosition.xyz = vgDeform(mvPosition.xyz);\nmvPosition = modelViewMatrix * mvPosition;');
}
function worldposChunk() {
  return THREE.ShaderChunk.worldpos_vertex.replace(
    'worldPosition = modelMatrix * worldPosition;',
    'worldPosition.xyz = vgDeform(worldPosition.xyz);\n\tworldPosition = modelMatrix * worldPosition;');
}

const KINDS = {
  branch: {
    grow: true,
    vertexPars: `attribute vec4 aInfo; uniform vec3 uBark[${SPECIES.length}]; varying vec3 vBarkCol;`,
    begin: `transformed.xz *= mix(1.0, aInfo.z, position.y);`,
    uv: `
      #ifdef USE_MAP
      float vgLen = length(instanceMatrix[1].xyz);
      float vgRad = length(instanceMatrix[0].xyz);
      vMapUv = vec2(uv.x * max(1.0, floor(vgRad * 40.0)), uv.y * vgLen * 1.6 + aInfo.y * 7.0);
      #endif`,
    extraVertex: `vec3 vgB = uBark[int(aInfo.x + 0.5)]; vgB = mix(vec3(dot(vgB, vec3(0.3, 0.59, 0.11))), vgB, 0.62); vBarkCol = mix(vgB, vec3(0.42, 0.4, 0.38), aInfo.w);`,
    fragPars: `varying vec3 vBarkCol;`,
    color: `diffuseColor.rgb *= vBarkCol;`
  },
  root: {
    grow: false,
    vertexPars: `attribute vec4 aInfo; varying float vRootLvl;`,
    begin: `transformed.xz *= mix(1.0, aInfo.z, position.y);`,
    extraVertex: `vRootLvl = aInfo.w;`,
    fragPars: `varying float vRootLvl;`,
    color: `diffuseColor.rgb *= mix(vec3(0.85, 0.66, 0.46), vec3(1.0, 0.88, 0.7), vRootLvl / 3.0);`,
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.18;`
  },
  leaf: {
    grow: true,
    vertexPars: `attribute vec4 aLeaf; attribute vec3 aAutumn; varying float vAut; varying vec3 vAutC;`,
    begin: `
      float vgS = vgSince();
      float vgSeas = vgSeason();
      float vgFall = vgSeas + (aLeaf.x - 0.5) * 0.06;
      float vgPres = smoothstep(0.0, 0.07, vgS + aLeaf.x * 0.015) * (1.0 - smoothstep(vgFall, vgFall + 0.025, vgS));
      float vgAut = smoothstep(vgFall - 0.1, vgFall - 0.01, vgS);
      if (aLeaf.y < 0.5) { vgPres = 1.0; vgAut = 0.0; }
      vAut = vgAut; vAutC = aAutumn;
      transformed *= vgPres;
      transformed.x += sin(uClock * 5.0 + aLeaf.x * 40.0) * 0.06 * position.y * uWind;
      transformed.z += cos(uClock * 4.3 + aLeaf.x * 23.0) * 0.04 * position.y * uWind;`,
    uv: `
      #ifdef USE_MAP
      vMapUv = uv * 0.5 + vec2(mod(aLeaf.z, 2.0), 1.0 - floor(aLeaf.z / 2.0)) * 0.5;
      #endif`,
    fragPars: `varying float vAut; varying vec3 vAutC;`,
    color: `
      #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
      diffuseColor.rgb *= mix(vColor.rgb, vAutC, vAut);
      #endif`,
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.09 * uDaylight;`
  },
  fruit: {
    grow: false,
    vertexPars: `attribute vec4 aInfo; varying float vRipe;`,
    begin: `
      float vgS = vgSince();
      float vgSeas = vgSeason();
      float f0 = vgSeas - 0.3 + aInfo.x * 0.04, f1 = vgSeas + 0.02;
      float pres = smoothstep(f0, f0 + 0.05, vgS) * (1.0 - smoothstep(f1, f1 + 0.03, vgS));
      vRipe = smoothstep(f0 + 0.04, vgSeas - 0.06, vgS);
      transformed *= pres * (0.45 + 0.55 * vRipe);`,
    fragPars: `varying float vRipe;`,
    color: `
      #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
      diffuseColor.rgb *= mix(vec3(0.35, 0.55, 0.18), vColor.rgb, vRipe);
      #endif`,
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.06 * uDaylight;`
  },
  blossom: {
    grow: false,
    vertexPars: `attribute vec4 aInfo;`,
    begin: `
      float vgB = fract(fract(uTime) - uLeafOut + 0.07);
      float pres = smoothstep(0.0, 0.02, vgB) * (1.0 - smoothstep(0.075, 0.12, vgB + (aInfo.x - 0.5) * 0.03));
      transformed *= pres;`,
    fragPars: ``,
    color: `
      #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
      diffuseColor.rgb *= vColor.rgb;
      #endif`,
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.25 * uDaylight;`
  }
};

export function patch(material, kind) {
  const K = KINDS[kind];
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, U);
    let vs = shader.vertexShader;
    vs = vs.replace('#include <common>', `#include <common>\n${COMMON}\n${K.grow ? GROW : NOGROW}\n${K.vertexPars || ''}`);
    vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>\n${K.begin || ''}`);
    if (K.uv) vs = vs.replace('#include <uv_vertex>', `#include <uv_vertex>\n${K.uv}`);
    vs = vs.replace('#include <project_vertex>', projectChunk());
    vs = vs.replace('#include <worldpos_vertex>', worldposChunk());
    if (K.extraVertex) vs = vs.replace('#include <fog_vertex>', `#include <fog_vertex>\n${K.extraVertex}`);
    shader.vertexShader = vs;
    let fs = shader.fragmentShader;
    fs = fs.replace('#include <common>', `#include <common>\nuniform float uDaylight, uUnder;\n${K.fragPars || ''}`);
    if (K.color) {
      if (fs.includes('#include <color_fragment>')) fs = fs.replace('#include <color_fragment>', K.color);
    }
    if (K.emissive && fs.includes('#include <emissivemap_fragment>'))
      fs = fs.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${K.emissive}`);
    shader.fragmentShader = fs;
  };
  material.customProgramCacheKey = () => 'verdant-' + kind + (material.isMeshDepthMaterial ? '-d' : '');
  return material;
}

/** Depth material for shadow casting that runs the same vertex deformation. */
export function depthFor(kind, map = null, alphaTest = 0) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest });
  patch(m, kind);
  return m;
}
