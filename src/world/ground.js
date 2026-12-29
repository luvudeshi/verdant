// Ground plane (procedural soil / meadow / leaf-litter shading driven by the
// simulated light map) and an instanced meadow of ~120k wind-blown grass blades.
import * as THREE from 'three';
import { U } from './materials.js';
import { PLOT } from '../sim/forest.js';

const LIGHT_SAMPLE = /* glsl */`
uniform sampler2D uLightMap;
float plotLight(vec2 p, out float inPlot) {
  vec2 luv = (p + ${(PLOT / 2).toFixed(1)}) / ${PLOT.toFixed(1)};
  inPlot = step(0.0, luv.x) * step(luv.x, 1.0) * step(0.0, luv.y) * step(luv.y, 1.0);
  return inPlot > 0.5 ? texture2D(uLightMap, luv).r : 1.0;
}`;

export const groundUniforms = {
  uGrassA: { value: new THREE.Color('#4d6b2c') },
  uGrassB: { value: new THREE.Color('#6f8a3a') },
  uLitter: { value: new THREE.Color('#6a4f2e') },
  uSoil: { value: new THREE.Color('#4a3828') },
  uGrassTint: { value: new THREE.Color('#ffffff') },
  uGrassH: { value: 1 },
  uPlants: { value: Array.from({ length: 64 }, () => new THREE.Vector3(0, 0, -1)) }
};

export function createGround() {
  const geo = new THREE.PlaneGeometry(900, 900, 1, 1).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, transparent: true });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, U, groundUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorld;
        uniform sampler2D uNoise;
        uniform vec3 uGrassA, uGrassB, uLitter, uSoil, uGrassTint;
        uniform float uSnow, uOverlay, uUnder, uTime;
        uniform vec3 uHover;
        uniform vec3 uPlants[64];
        ${LIGHT_SAMPLE}
        vec3 heat(float t) {
          vec3 a = vec3(0.05, 0.05, 0.25), b = vec3(0.1, 0.45, 0.55), c = vec3(0.45, 0.8, 0.3), d = vec3(1.0, 0.92, 0.35);
          return t < 0.33 ? mix(a, b, t / 0.33) : t < 0.66 ? mix(b, c, (t - 0.33) / 0.33) : mix(c, d, (t - 0.66) / 0.34);
        }`)
      .replace('#include <color_fragment>', `
        vec2 p = vWorld.xz;
        float n1 = texture2D(uNoise, p * 0.035).r, n2 = texture2D(uNoise, p * 0.19).r, n3 = texture2D(uNoise, p * 0.9).r;
        float n = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
        float inPlot;
        float light = plotLight(p, inPlot);
        vec3 meadow = mix(uGrassA, uGrassB, smoothstep(0.35, 0.65, n)) * uGrassTint * 0.82;
        vec3 litter = mix(uLitter, uSoil, n2) * (0.8 + 0.4 * n3);
        vec3 col = mix(mix(litter, meadow, 0.35), meadow, smoothstep(0.25, 0.75, light));
        // mulch rings around each planted tree
        float mulch = 0.0;
        for (int i = 0; i < 64; i++) {
          vec3 pl = uPlants[i];
          if (pl.z < 0.0) break;
          float d = length(p - pl.xy);
          mulch = max(mulch, 1.0 - smoothstep(pl.z * 0.75, pl.z, d + (n3 - 0.5) * 0.25));
        }
        vec3 mulchC = mix(vec3(0.24, 0.16, 0.09), vec3(0.42, 0.3, 0.18), n3) ;
        col = mix(col, mulchC, mulch * 0.92);
        // snow settles less under dense canopy
        col = mix(col, vec3(0.88, 0.92, 0.98) * (0.92 + 0.08 * n3), uSnow * smoothstep(0.1, 0.5, light + 0.25));
        // light-map overlay: what fraction of full sun reaches the ground
        vec3 hm = heat(light);
        float grid = 0.0;
        vec2 gp = fract(p / 2.0);
        grid = (1.0 - smoothstep(0.0, 0.03, min(gp.x, gp.y))) * 0.25;
        col = mix(col, hm + grid, uOverlay * inPlot * 0.85);
        // plot boundary
        vec2 e = abs(p) - ${(PLOT / 2).toFixed(1)};
        float edge = 1.0 - smoothstep(0.0, 0.12, abs(max(e.x, e.y)));
        col = mix(col, vec3(0.95, 0.9, 0.7), edge * 0.35 * max(uOverlay, 0.35));
        // hover ring
        float hd = length(p - uHover.xz);
        float ring = (1.0 - smoothstep(0.0, 0.06, abs(hd - uHover.y))) * step(0.0, uHover.y);
        col = mix(col, vec3(1.0, 0.95, 0.7), ring * 0.9);
        diffuseColor.rgb = col;
        diffuseColor.a = 1.0 - 0.9 * uUnder;`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  return mesh;
}

export function createGrass(count = 120000, extent = 80) {
  // a single blade: 4 segments, tapering to a point
  const seg = 4, pos = [], uv = [], col = [], idx = [];
  for (let s = 0; s <= seg; s++) {
    const t = s / seg, w = 0.045 * (1 - t * 0.92);
    pos.push(-w, t, 0, w, t, 0);
    uv.push(0, t, 1, t);
    const c = 0.35 + 0.65 * t;
    col.push(c, c, c, c, c, c);
    if (s < seg) { const a = s * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, U, groundUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uClock, uWind, uSnow, uUnder, uGrassH, uOverlay;
        uniform vec3 uGrassA, uGrassB, uGrassTint;
        uniform vec3 uPlants[64];
        varying float vGrassY;
        ${LIGHT_SAMPLE}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 0.0, 1.0);')
      .replace('#include <begin_vertex>', `
        vec3 transformed = position;
        vec3 org = vec3(instanceMatrix[3].x, 0.0, instanceMatrix[3].z);
        float inPlot;
        float light = plotLight(org.xz, inPlot);
        float hs = mix(0.18, 1.0, smoothstep(0.25, 0.85, light)) * (1.0 - 0.85 * uSnow) * (1.0 - uUnder) * (1.0 - 0.85 * uOverlay) * uGrassH;
        for (int i = 0; i < 64; i++) {
          vec3 pl = uPlants[i];
          if (pl.z < 0.0) break;
          hs *= smoothstep(pl.z * 0.7, pl.z * 1.05, length(org.xz - pl.xy));
        }
        transformed.y *= hs;
        float bend = position.y * position.y;
        float ph = uClock * 1.7 + org.x * 0.31 + org.z * 0.23;
        transformed.z += (sin(ph) * 0.5 + 0.6) * bend * 0.22 * uWind;
        transformed.x += cos(ph * 0.7) * bend * 0.08 * uWind;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vGrassY = position.y;
        vec2 orgc = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
        vColor.rgb *= mix(uGrassA, uGrassB, fract(sin(dot(orgc, vec2(12.9898, 78.233))) * 43758.5453)) * uGrassTint * 1.25;`);
  };
  const origCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = shader => {
    origCompile(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGrassY;')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        // grass lit like a canopy: mostly world-up normal, a little of the blade's own
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.75));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.05 * vGrassY;');
  };
  const mesh = new THREE.InstancedMesh(g, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  for (let i = 0; i < count; i++) {
    // denser near the plot, sparser far away
    const r = Math.pow(Math.random(), 0.62) * extent * 0.5, a = Math.random() * Math.PI * 2;
    p.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    e.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 0.4);
    q.setFromEuler(e);
    const h = 0.18 + Math.random() * 0.32;
    s.set(1 + Math.random(), h, 1);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}
