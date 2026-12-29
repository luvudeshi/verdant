// Falling autumn leaves (CPU-simulated flutter), snowfall and summer-night fireflies.
import * as THREE from 'three';
import { U } from './materials.js';
import { softDot } from './textures.js';

export class FallingLeaves {
  constructor(scene, atlas, max = 1800) {
    this.max = max;
    const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.type = new Float32Array(max);
    g.setAttribute('aType', new THREE.InstancedBufferAttribute(this.type, 1));
    const mat = new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.7 });
    mat.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aType;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = uv * 0.5 + vec2(mod(aType, 2.0), 1.0 - floor(aType / 2.0)) * 0.5;\n#endif');
    };
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.p = [];
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3(); this._v = new THREE.Vector3();
  }
  spawn(list) {
    for (const l of list) {
      if (this.p.length >= this.max) break;
      this.p.push({ x: l.x, y: l.y, z: l.z, vx: 0, vy: 0, vz: 0, rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        w: 2 + Math.random() * 3, ph: Math.random() * 6, life: 0, ground: 0, r: l.r, g: l.g, b: l.b, type: l.type, s: 0.08 + Math.random() * 0.06 });
    }
  }
  update(dt, wind) {
    const P = this.p;
    for (let i = P.length - 1; i >= 0; i--) {
      const q = P[i];
      q.life += dt;
      if (q.y > 0.02) {
        q.ph += dt * q.w;
        q.vx = Math.sin(q.ph) * 0.6 + wind * 0.8; q.vz = Math.cos(q.ph * 0.7) * 0.5; q.vy = -0.55 - 0.25 * Math.sin(q.ph * 2);
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        q.rx += dt * 3; q.rz += dt * 2.3;
        if (q.y <= 0.02) { q.y = 0.02; q.rx = -Math.PI / 2; q.rz = Math.random() * 6; }
      } else { q.ground += dt; }
      if (q.ground > 6 || q.life > 40) P.splice(i, 1);
    }
    const n = P.length, M = this.mesh;
    for (let i = 0; i < n; i++) {
      const q = P[i];
      const shrink = q.ground > 4 ? Math.max(0, 1 - (q.ground - 4) / 2) : 1;
      this._e.set(q.rx, q.ry, q.rz);
      this._q.setFromEuler(this._e);
      this._s.setScalar(q.s * shrink);
      this._v.set(q.x, q.y, q.z);
      this._m.compose(this._v, this._q, this._s);
      M.setMatrixAt(i, this._m);
      M.instanceColor.setXYZ(i, q.r, q.g, q.b);
      this.type[i] = q.type;
    }
    M.count = n;
    M.instanceMatrix.needsUpdate = true;
    M.instanceColor.needsUpdate = true;
    M.geometry.attributes.aType.needsUpdate = true;
  }
  clear() { this.p.length = 0; }
}

function particleField(count, box, attrs) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), rnd = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * box[0];
    pos[i * 3 + 1] = Math.random() * box[1];
    pos[i * 3 + 2] = (Math.random() - 0.5) * box[2];
    rnd[i] = Math.random();
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 200);
  return g;
}

export function createSnow(scene) {
  const g = particleField(9000, [70, 30, 70]);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uClock: U.uClock, uSnow: U.uSnow, uMap: { value: softDot() }, uPR: { value: 1 } },
    vertexShader: `attribute float aRnd; uniform float uClock; uniform float uPR; varying float vA;
      void main(){
        vec3 p = position;
        p.y = mod(p.y - uClock * (0.8 + aRnd * 0.6), 30.0);
        p.x += sin(uClock * 0.7 + aRnd * 30.0) * 0.6;
        p.z += cos(uClock * 0.5 + aRnd * 20.0) * 0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uPR * (14.0 + aRnd * 10.0) / -mv.z;
        vA = smoothstep(0.0, 2.0, p.y);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uSnow; varying float vA;
      void main(){ float a = texture2D(uMap, gl_PointCoord).a; gl_FragColor = vec4(vec3(1.0), a * uSnow * vA * 0.9); }`
  });
  const pts = new THREE.Points(g, m);
  pts.renderOrder = 5;
  scene.add(pts);
  return pts;
}

export function createFireflies(scene) {
  const g = particleField(500, [46, 3, 46]);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uClock: U.uClock, uAmt: { value: 0 }, uMap: { value: softDot() }, uPR: { value: 1 } },
    vertexShader: `attribute float aRnd; uniform float uClock; uniform float uPR; varying float vB;
      void main(){
        vec3 p = position;
        p.x += sin(uClock * 0.3 + aRnd * 40.0) * 1.5;
        p.y = 0.3 + abs(sin(uClock * 0.2 + aRnd * 9.0)) * 2.5;
        p.z += cos(uClock * 0.25 + aRnd * 31.0) * 1.5;
        vB = pow(max(0.0, sin(uClock * (1.5 + aRnd) + aRnd * 50.0)), 6.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uPR * 40.0 / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uAmt; varying float vB;
      void main(){ float a = texture2D(uMap, gl_PointCoord).a; gl_FragColor = vec4(vec3(0.85, 1.0, 0.35) * 3.0 * a * vB * uAmt, a * vB * uAmt); }`
  });
  const pts = new THREE.Points(g, m);
  scene.add(pts);
  return pts;
}
