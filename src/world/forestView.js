// Turns simulation snapshots into instanced GPU geometry.
import * as THREE from 'three';
import { patch, depthFor } from './materials.js';
import { leafAtlas, barkTexture, blossomTexture } from './textures.js';

function unitCylinder(radial) {
  const g = new THREE.CylinderGeometry(1, 1, 1, radial, 1, true);
  g.translate(0, 0.5, 0);
  return g;
}

export class ForestView {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.rootGroup = new THREE.Group();
    scene.add(this.group, this.rootGroup);
    this.meshes = {};
    const atlas = leafAtlas(), bark = barkTexture(), blossom = blossomTexture();
    this.geo = {
      branch: unitCylinder(8),
      leaf: new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
      fruit: new THREE.IcosahedronGeometry(1, 2),
      blossom: new THREE.PlaneGeometry(1, 1),
      root: unitCylinder(5)
    };
    this.mat = {
      branch: patch(new THREE.MeshStandardMaterial({ map: bark, roughness: 0.92, metalness: 0 }), 'branch'),
      leaf: patch(new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.62, metalness: 0 }), 'leaf'),
      fruit: patch(new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0 }), 'fruit'),
      blossom: patch(new THREE.MeshStandardMaterial({ map: blossom, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 }), 'blossom'),
      root: patch(new THREE.MeshStandardMaterial({ color: '#d2ac83', roughness: 0.85 }), 'root')
    };
    this.depth = {
      branch: depthFor('branch'),
      leaf: depthFor('leaf', atlas, 0.42),
      fruit: depthFor('fruit'),
      blossom: depthFor('blossom', blossom, 0.4)
    };
    this.snap = null;
  }

  build(key, matArr, attrs, color, parent) {
    const old = this.meshes[key];
    if (old) { parent.remove(old); old.geometry.dispose(); old.dispose(); }
    const n = matArr.length / 16;
    if (!n) { this.meshes[key] = null; return; }
    const g = this.geo[key].clone();
    for (const [name, [arr, size]] of Object.entries(attrs)) g.setAttribute(name, new THREE.InstancedBufferAttribute(arr, size));
    const m = new THREE.InstancedMesh(g, this.mat[key], n);
    m.instanceMatrix = new THREE.InstancedBufferAttribute(matArr, 16);
    if (color) m.instanceColor = new THREE.InstancedBufferAttribute(color, 3);
    m.frustumCulled = false;
    m.castShadow = key !== 'root';
    m.receiveShadow = true;
    if (this.depth[key]) m.customDepthMaterial = this.depth[key];
    parent.add(m);
    this.meshes[key] = m;
  }

  apply(snap) {
    this.snap = snap;
    const b = snap.branches, l = snap.leaves, f = snap.fruits, bl = snap.blossoms, r = snap.roots;
    this.build('branch', b.mat, { aGrow: [b.grow, 4], aInfo: [b.info, 4] }, null, this.group);
    this.build('leaf', l.mat, { aGrow: [l.grow, 4], aLeaf: [l.info, 4], aAutumn: [l.autumn, 3] }, l.color, this.group);
    this.build('fruit', f.mat, { aInfo: [f.info, 4] }, f.color, this.group);
    this.build('blossom', bl.mat, { aInfo: [bl.info, 4] }, bl.color, this.group);
    this.build('root', r.mat, { aInfo: [r.info, 4] }, null, this.rootGroup);
  }

  /** Random leaf positions for the falling-leaves particle system. */
  sampleLeaves(n, deciduousOnly = true) {
    const l = this.snap?.leaves;
    if (!l || !l.mat.length) return [];
    const count = l.mat.length / 16, out = [];
    for (let k = 0; k < n * 4 && out.length < n; k++) {
      const i = Math.floor(Math.random() * count);
      if (deciduousOnly && l.info[i * 4 + 1] < 0.5) continue;
      out.push({ x: l.mat[i * 16 + 12], y: l.mat[i * 16 + 13], z: l.mat[i * 16 + 14],
        r: l.autumn[i * 3], g: l.autumn[i * 3 + 1], b: l.autumn[i * 3 + 2], type: l.info[i * 4 + 2] });
    }
    return out;
  }
}
