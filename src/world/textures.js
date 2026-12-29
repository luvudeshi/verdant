// Procedurally painted textures: no image assets, everything is generated at boot.
import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

// 2x2 atlas: 0 broad, 1 lobed, 2 needle cluster, 3 slender/lanceolate.
export function leafAtlas() {
  const S = 256;
  const [c, g] = canvas(S * 2, S * 2);
  g.clearRect(0, 0, S * 2, S * 2);
  const tile = (i, draw) => {
    g.save();
    g.translate((i % 2) * S, Math.floor(i / 2) * S);
    // atlas tiles are sampled with uv (0,0) at bottom-left: leaf base at the bottom of the tile
    g.translate(S / 2, S);
    g.scale(1, -1);
    draw();
    g.restore();
  };
  const fillVeins = (path, len) => {
    const grad = g.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0, '#e9f2df'); grad.addColorStop(1, '#ffffff');
    g.fillStyle = grad;
    g.fill(path);
    g.strokeStyle = 'rgba(120,140,100,0.55)';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 6); g.lineTo(0, len * 0.92); g.stroke();
    g.lineWidth = 1.5;
    for (let k = 1; k < 7; k++) {
      const y = len * k / 8;
      g.beginPath(); g.moveTo(0, y); g.lineTo(-len * 0.22, y + len * 0.1); g.moveTo(0, y); g.lineTo(len * 0.22, y + len * 0.1); g.stroke();
    }
  };
  // broad ovate leaf
  tile(0, () => {
    const L = 240, p = new Path2D();
    p.moveTo(0, 8);
    p.bezierCurveTo(95, 50, 92, 170, 0, L);
    p.bezierCurveTo(-92, 170, -95, 50, 0, 8);
    g.fillStyle = '#ffffff'; g.fillRect(-3, 0, 6, 14);
    fillVeins(p, L);
  });
  // lobed leaf (oak / fig)
  tile(1, () => {
    const L = 240, p = new Path2D();
    p.moveTo(0, 8);
    const lobes = 4;
    const pts = [];
    for (let k = 0; k <= lobes * 2; k++) {
      const t = k / (lobes * 2);
      const y = 12 + t * (L - 20);
      const w = Math.sin(Math.PI * Math.min(1, t * 1.05)) * 92 * (k % 2 ? 0.55 : 1);
      pts.push([w, y]);
    }
    for (const [x, y] of pts) p.lineTo(x, y);
    for (let k = pts.length - 1; k >= 0; k--) p.lineTo(-pts[k][0], pts[k][1]);
    p.closePath();
    g.lineJoin = 'round';
    g.fillStyle = '#fff';
    fillVeins(p, L);
    g.lineWidth = 14; g.strokeStyle = '#f4f8ef'; g.stroke(p);
  });
  // needle fascicle
  tile(2, () => {
    g.strokeStyle = '#ffffff';
    g.lineCap = 'round';
    for (let k = 0; k < 26; k++) {
      const a = (k / 25 - 0.5) * 1.5;
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(0, 4);
      g.quadraticCurveTo(Math.sin(a) * 60, 120, Math.sin(a) * 120, 236 * Math.cos(a * 0.6));
      g.stroke();
    }
  });
  // slender lanceolate leaf
  tile(3, () => {
    const L = 246, p = new Path2D();
    p.moveTo(0, 6);
    p.bezierCurveTo(48, 50, 46, 190, 0, L);
    p.bezierCurveTo(-46, 190, -48, 50, 0, 6);
    fillVeins(p, L);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  return tex;
}

export function blossomTexture() {
  const S = 128;
  const [c, g] = canvas(S, S);
  g.translate(S / 2, S / 2);
  for (let k = 0; k < 5; k++) {
    g.save();
    g.rotate(k * Math.PI * 2 / 5);
    const grad = g.createRadialGradient(0, -24, 2, 0, -24, 30);
    grad.addColorStop(0, '#ffffff'); grad.addColorStop(1, '#f3e9ee');
    g.fillStyle = grad;
    g.beginPath(); g.ellipse(0, -26, 17, 26, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  g.fillStyle = '#f7d04a';
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * 9, Math.sin(a) * 9, 2.6, 0, Math.PI * 2); g.fill(); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function noise2(seed) {
  const p = new Uint8Array(512);
  let s = seed;
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const grad = (h, x, y) => ((h & 1) ? x : -x) + ((h & 2) ? y : -y);
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const a = p[X] + Y, b = p[X + 1] + Y;
    const l1 = grad(p[a], x, y) + u * (grad(p[b], x - 1, y) - grad(p[a], x, y));
    const l2 = grad(p[a + 1], x, y - 1) + u * (grad(p[b + 1], x - 1, y - 1) - grad(p[a + 1], x, y - 1));
    return l1 + v * (l2 - l1);
  };
}

// Tileable grayscale bark: vertical furrows plus fine grain. Returns [map, bump].
export function barkTexture() {
  const W = 256, H = 512;
  const [c, g] = canvas(W, H);
  const img = g.createImageData(W, H);
  const n = noise2(11);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    // periodic in u by sampling on a circle-ish wrap
    const fx = Math.cos(u * Math.PI * 2) * 1.3, fy = Math.sin(u * Math.PI * 2) * 1.3;
    let f = 0;
    f += n(fx * 3 + 10, v * 2.0 + fy * 3) * 0.6;
    f += n(fx * 9 + 3, v * 6 + fy * 9) * 0.3;
    f += n(fx * 24, v * 30 + fy * 24) * 0.15;
    const furrow = Math.pow(Math.abs(Math.sin(u * Math.PI * 7 + f * 3.5)), 0.6);
    const val = Math.max(0, Math.min(1, 0.35 + furrow * 0.55 + f * 0.25));
    const i = (y * W + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = val * 255;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function soilNoiseTexture() {
  const S = 256;
  const [c, g] = canvas(S, S);
  const img = g.createImageData(S, S);
  const n = noise2(3);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S * 8, v = y / S * 8;
    let f = n(u, v) * 0.5 + n(u * 2.1, v * 2.1) * 0.25 + n(u * 4.3, v * 4.3) * 0.125 + n(u * 9, v * 9) * 0.07;
    const val = Math.max(0, Math.min(1, 0.5 + f));
    const i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = val * 255;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function softDot() {
  const S = 64;
  const [c, g] = canvas(S, S);
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}
