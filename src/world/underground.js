// The "Wood Wide Web" view: a cut-away soil block whose horizons are coloured
// from the site's SoilGrids profile, plus the common mycorrhizal network as
// bioluminescent hyphal strands with carbon pulses flowing source -> sink.
import * as THREE from 'three';
import { U } from './materials.js';
import { softDot } from './textures.js';
import { PLOT } from '../sim/forest.js';

const DEPTH = 4.5;
const GUILD_COLORS = { ECM: new THREE.Color('#58f5d0'), AM: new THREE.Color('#9a86ff'), ERM: new THREE.Color('#ff7ac8') };

function soilColor(layer) {
  // Munsell-ish heuristic: organic carbon darkens, clay reddens, sand lightens.
  const soc = Math.min(1, (layer.soc || 8) / 60), clay = (layer.clay || 20) / 100, sand = (layer.sand || 40) / 100;
  const c = new THREE.Color(0.42 + 0.12 * clay + 0.16 * sand, 0.31 + 0.12 * sand, 0.22 + 0.06 * sand);
  c.multiplyScalar(1 - 0.55 * soc);
  return c;
}

export class Underground {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.horizon = Array.from({ length: 5 }, () => new THREE.Color('#5a4330'));
    this.soilUniforms = { uH: { value: this.horizon }, uBreaks: { value: [0.05, 0.15, 0.3, 0.6, 1.0] } };
    const box = new THREE.BoxGeometry(PLOT, DEPTH, PLOT);
    box.translate(0, -DEPTH / 2 - 0.01, 0);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false,
      uniforms: { ...this.soilUniforms, uUnder: U.uUnder, uNoise: U.uNoise },
      vertexShader: `varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.0); }`,
      fragmentShader: `
        varying vec3 vP; uniform vec3 uH[5]; uniform float uBreaks[5]; uniform float uUnder; uniform sampler2D uNoise;
        void main(){
          float d = -vP.y;
          vec2 q = abs(vP.x) > abs(vP.z) - 0.01 ? vP.zy : vP.xy;
          float n = texture2D(uNoise, q * 0.25).r * 0.6 + texture2D(uNoise, q * 1.3).r * 0.4;
          float dd = d + (n - 0.5) * 0.12;
          vec3 c = uH[4];
          for (int i = 4; i >= 0; i--) if (dd < uBreaks[i]) c = uH[i];
          c *= 0.75 + 0.5 * n;
          float pebble = smoothstep(0.78, 0.8, texture2D(uNoise, q * 3.1 + 7.0).r);
          c = mix(c, vec3(0.55, 0.52, 0.48), pebble * 0.6);
          float fade = smoothstep(${DEPTH.toFixed(1)}, 0.0, d) * 0.6 + 0.4;
          gl_FragColor = vec4(c * fade * 0.5, uUnder * 0.9);
          #include <colorspace_fragment>
        }`
    });
    this.box = new THREE.Mesh(box, mat);
    this.box.renderOrder = -1;
    this.group.add(this.box);

    // horizon labels drawn as thin bright lines on the walls
    this.lines = null;
    this.hyphae = null;
    this.pulses = null;
    this.dot = softDot();
  }

  setSoil(soil) {
    const depths = [0.05, 0.15, 0.3, 0.6, 1.0].map(v => v * DEPTH / 1.0);
    soil.layers.forEach((l, i) => this.horizon[i].copy(soilColor(l)));
    this.soilUniforms.uBreaks.value = depths;
  }

  setNetwork(edges, trees) {
    for (const o of [this.hyphae, this.pulses]) if (o) { this.group.remove(o); o.geometry.dispose(); }
    const pos = [], col = [];
    const pA = [], pB = [], pC = [], pPhase = [], pCol = [];
    const rnd = (() => { let s = 12345; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    const byId = new Map(trees.map(t => [t.id, t]));
    const maxFlow = Math.max(0.01, ...edges.map(e => Math.abs(e.flow)));
    const bez = (a, c, b, t) => [
      (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
      (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1],
      (1 - t) * (1 - t) * a[2] + 2 * (1 - t) * t * c[2] + t * t * b[2]
    ];
    for (const e of edges) {
      const strength = Math.sqrt(Math.abs(e.flow) / maxFlow);
      const c = (GUILD_COLORS[e.guild] || GUILD_COLORS.AM).clone().multiplyScalar(0.35 + 1.1 * strength);
      const strands = 3 + Math.round(strength * 4);
      for (let s = 0; s < strands; s++) {
        const a = [e.ax + (rnd() - 0.5) * 0.6, -0.25 - rnd() * 1.1, e.az + (rnd() - 0.5) * 0.6];
        const b = [e.bx + (rnd() - 0.5) * 0.6, -0.25 - rnd() * 1.1, e.bz + (rnd() - 0.5) * 0.6];
        const mid = [(a[0] + b[0]) / 2 + (rnd() - 0.5) * 2.2, -0.6 - rnd() * 2.0, (a[2] + b[2]) / 2 + (rnd() - 0.5) * 2.2];
        let prev = a;
        const N = 28;
        for (let k = 1; k <= N; k++) {
          const p = bez(a, mid, b, k / N);
          p[0] += (rnd() - 0.5) * 0.08; p[1] += (rnd() - 0.5) * 0.05; p[2] += (rnd() - 0.5) * 0.08;
          pos.push(...prev, ...p);
          col.push(c.r, c.g, c.b, c.r, c.g, c.b);
          // short side hyphae
          if (rnd() < 0.3) {
            const q = [p[0] + (rnd() - 0.5) * 0.5, p[1] + (rnd() - 0.5) * 0.3, p[2] + (rnd() - 0.5) * 0.5];
            pos.push(...p, ...q);
            col.push(c.r * 0.6, c.g * 0.6, c.b * 0.6, 0, 0, 0);
          }
          prev = p;
        }
        // carbon pulses travel from source (higher light) to sink
        const n = 2 + Math.round(strength * 6);
        const [src, dst] = e.flow >= 0 ? [a, b] : [b, a];
        for (let k = 0; k < n; k++) {
          pA.push(...src); pB.push(...dst); pC.push(...mid);
          pPhase.push(rnd(), 0.15 + 0.25 * rnd());
          pCol.push(c.r * 2.2, c.g * 2.2, c.b * 2.2);
        }
      }
    }
    // hyphal halos around every tree's root zone
    for (const t of trees) {
      if (t.dead) continue;
      const c = new THREE.Color('#bff7e6').multiplyScalar(0.35);
      const n = 16 + Math.min(50, Math.floor(t.rootR * 6));
      for (let k = 0; k < n; k++) {
        const ang = rnd() * Math.PI * 2, r0 = rnd() * t.rootR * 0.8;
        let p = [t.x + Math.cos(ang) * r0, -0.1 - rnd() * 1.8, t.z + Math.sin(ang) * r0];
        for (let s = 0; s < 4; s++) {
          const q = [p[0] + (rnd() - 0.5) * 0.4, p[1] + (rnd() - 0.5) * 0.15, p[2] + (rnd() - 0.5) * 0.4];
          pos.push(...p, ...q); col.push(c.r, c.g, c.b, c.r * 0.3, c.g * 0.3, c.b * 0.3);
          p = q;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.hyphae = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9 }));
    this.group.add(this.hyphae);

    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pA, 3));
    pg.setAttribute('aB', new THREE.Float32BufferAttribute(pB, 3));
    pg.setAttribute('aC', new THREE.Float32BufferAttribute(pC, 3));
    pg.setAttribute('aPhase', new THREE.Float32BufferAttribute(pPhase, 2));
    pg.setAttribute('color', new THREE.Float32BufferAttribute(pCol, 3));
    pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 100);
    this.pulses = new THREE.Points(pg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      uniforms: { uClock: U.uClock, uMap: { value: this.dot }, uScale: { value: 1 } },
      vertexShader: `
        attribute vec3 aB; attribute vec3 aC; attribute vec2 aPhase; varying vec3 vC; varying float vA;
        uniform float uClock; uniform float uScale;
        void main(){
          float t = fract(aPhase.x + uClock * aPhase.y);
          vec3 p = (1.0-t)*(1.0-t)*position + 2.0*(1.0-t)*t*aC + t*t*aB;
          vC = color; vA = sin(t * 3.14159);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uScale * 70.0 / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D uMap; varying vec3 vC; varying float vA;
        void main(){ vec4 s = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vC * s.a * vA, s.a * vA); }`
    }));
    this.group.add(this.pulses);
  }

  update(under, pixelRatio) {
    this.group.visible = under > 0.01;
    if (this.hyphae) this.hyphae.material.opacity = under;
    if (this.pulses) this.pulses.material.uniforms.uScale.value = under * pixelRatio;
  }
}
