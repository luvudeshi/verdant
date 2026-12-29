// Verdant forest simulation.
//
// Trees grow with the self-organizing tree model of Palubicki et al.
// ("Self-organizing tree models for image synthesis", SIGGRAPH 2009):
//   1. every young shoot casts a pyramid of shadow into a shared voxel grid,
//      skewed along the site's real light-weighted mean sun vector;
//   2. each bud reads its light exposure Q from the grid;
//   3. Q is accumulated basipetally (tips -> root);
//   4. resource proportional to Q is distributed acropetally with the
//      Borchert-Honda extended model (apical dominance lambda);
//   5. buds grow shoots whose direction blends heading, the local light
//      gradient (phototropism) and gravitropism;
//   6. branches that don't pay for themselves are shed; radii follow the
//      pipe model (da Vinci rule, exponent 2.5).
// On top of that, forest-scale ecology couples all trees: competition for
// soil water in a root-zone grid, nitrogen fixation, juglone allelopathy,
// frost and drought from the real weather record, and carbon transfer through
// common mycorrhizal networks (ECM / AM guilds, alder bridging both).

import { SPECIES, suitability } from '../data/species.js';

export const PLOT = 48;          // metres, square plot centred on origin
const CELL = 0.5;                // shadow voxel size (m)
const NX = PLOT / CELL, NZ = PLOT / CELL, NY = 64;
const QMAX = 6, SHADOW_B = 1.9, FULL_LIGHT = 2.6, COLUMN = 0.05;
const ALPHA = 4.0;               // resource per unit light
const PIPE_N = 2.25;
const CARBON_PER_Q = 0.055;      // kg C represented by one unit of light-resource
const WCELL = 1;                 // water/nitrogen grid cell (m)
const WN = PLOT / WCELL;
const DEG = Math.PI / 180;
const GOLDEN = 137.5 * DEG;
const LEAF_MULT = 4.2, LEAF_SIZE = 1.75, BARK_VIS = 1.45; // render leaves as clusters around each shoot

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; }
function perpBasis(d) {
  const a = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm3([d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]]);
  const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  return [u, w];
}
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
const srgbToLinear = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function color(h) { return hexToRgb(h).map(srgbToLinear); }

// --------------------------------------------------------------- shadow grid

class ShadowGrid {
  constructor() { this.s = new Float32Array(NX * NY * NZ); this.sx = 0; this.sz = 0; }
  setSun(v) {
    const y = Math.max(0.35, v[1]);
    this.sx = Math.max(-1.3, Math.min(1.3, -v[0] / y));
    this.sz = Math.max(-1.3, Math.min(1.3, -v[2] / y));
  }
  clear() { this.s.fill(0); }
  cell(x, y, z) {
    return [Math.floor((x + PLOT / 2) / CELL), Math.floor(y / CELL), Math.floor((z + PLOT / 2) / CELL)];
  }
  cast(x, y, z, a) {
    const [i0, j0, k0] = this.cell(x, y, z);
    const s = this.s;
    for (let q = 0; q <= QMAX; q++) {
      const j = j0 - q;
      if (j < 0) break;
      if (j >= NY) continue;
      const v = a * Math.pow(SHADOW_B, -q);
      const ci = i0 + Math.round(this.sx * q), ck = k0 + Math.round(this.sz * q);
      const base = j * NX * NZ;
      for (let di = -q; di <= q; di++) {
        const i = ci + di;
        if (i < 0 || i >= NX) continue;
        for (let dk = -q; dk <= q; dk++) {
          const k = ck + dk;
          if (k < 0 || k >= NZ) continue;
          s[base + k * NX + i] += v;
        }
      }
    }
    // Long-range attenuation (Beer-Lambert-like): foliage keeps intercepting light
    // all the way to the ground along the sun direction, so understories get shaded.
    const c = a * COLUMN;
    for (let q = QMAX + 1; q <= j0; q++) {
      const j = j0 - q;
      if (j >= NY) continue;
      const ci = i0 + Math.round(this.sx * q), ck = k0 + Math.round(this.sz * q);
      const base = j * NX * NZ;
      for (let di = -1; di <= 1; di++) {
        const i = ci + di;
        if (i < 0 || i >= NX) continue;
        for (let dk = -1; dk <= 1; dk++) {
          const k = ck + dk;
          if (k < 0 || k >= NZ) continue;
          s[base + k * NX + i] += (di === 0 && dk === 0) ? c : c * 0.5;
        }
      }
    }
  }
  at(i, j, k) {
    if (i < 0 || i >= NX || k < 0 || k >= NZ || j < 0) return 0;
    if (j >= NY) return 0;
    return this.s[j * NX * NZ + k * NX + i];
  }
  sample(x, y, z) { const [i, j, k] = this.cell(x, y, z); return this.at(i, j, k); }
  gradient(x, y, z) {
    const [i, j, k] = this.cell(x, y, z);
    return [
      this.at(i + 1, j, k) - this.at(i - 1, j, k),
      this.at(i, j + 1, k) - this.at(i, j - 1, k),
      this.at(i, j, k + 1) - this.at(i, j, k - 1)
    ];
  }
  groundLight(out) {
    // light reaching ~0.5 m above ground, per column
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
      const s = this.at(i, 1, k);
      out[k * NX + i] = Math.max(0, Math.min(1, (FULL_LIGHT - s) / FULL_LIGHT));
    }
    return out;
  }
}

// --------------------------------------------------------------- tree

let NEXT_ID = 1;

export class Tree {
  constructor(sp, x, z, year, seed) {
    this.id = NEXT_ID++;
    this.sp = sp;
    this.x = x; this.z = z;
    this.planted = year;
    this.rng = mulberry(seed);
    this.dead = false; this.deathYear = null; this.cause = null;
    this.lowLightYears = 0;
    this.nodes = [];
    this.env = 1; this.water = 1; this.nitro = 1; this.jugl = 0; this.netFlow = 0; this.climate = 1;
    this.light = 1; this.Q = 0; this.foliage = 0;
    this.stats = { height: 0, dbh: 0, biomass: 0, co2: 0, canopyR: 0.3, rootR: 0.6, yield: 0, leafArea: 0 };
    const root = this.addNode(-1, x, 0, z, 0, 1, 0, 0, year, 0);
    root.stems = [];
    const r = this.rng;
    const nStems = sp.stems;
    for (let s = 0; s < nStems; s++) {
      const tilt = nStems > 1 ? (14 + r() * 14) * DEG : (r() - 0.5) * 6 * DEG;
      const ang = (s / nStems) * Math.PI * 2 + r() * 0.8;
      let d = norm3([Math.sin(tilt) * Math.cos(ang), Math.cos(tilt), Math.sin(tilt) * Math.sin(ang)]);
      let parent = 0;
      let p = [x, 0, z];
      const seg = nStems > 1 ? 3 : 5;
      for (let m = 0; m < seg; m++) {
        const l = sp.internode * 0.85;
        d = norm3([d[0] + (r() - 0.5) * 0.12, d[1], d[2] + (r() - 0.5) * 0.12]);
        p = [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];
        const n = this.addNode(parent, p[0], p[1], p[2], d[0], d[1], d[2], l, year, 0);
        n.phyl = r() * Math.PI * 2 + m * GOLDEN;
        n.ox = x; n.oy = 0; n.oz = z;
        if (parent === 0) root.stems.push(n.i); else this.nodes[parent].m = n.i;
        parent = n.i;
      }
    }
    this.radii();
  }

  addNode(parent, x, y, z, dx, dy, dz, len, birth, order) {
    const n = {
      i: this.nodes.length, parent, x, y, z, dx, dy, dz, len, birth, order,
      m: -1, l: -1, r: this.sp.tipR, alive: true, tdead: false, phyl: 0,
      ox: x, oy: y, oz: z, L: 0, Q: 0, n: 0, v: 0, rand: this.rng()
    };
    this.nodes.push(n);
    return n;
  }

  isFoliage(n, year) { return n.alive && n.i > 0 && (year - n.birth <= this.sp.leafYears || (n.m < 0 && !n.tdead)); }

  castShadow(grid, year) {
    const sp = this.sp;
    const la = sp.leaves * sp.leafSize * sp.leafSize;
    const a = Math.max(0.6, Math.min(1.3, 0.5 + la * 5));
    this.shadowA = a;
    for (const n of this.nodes) if (this.isFoliage(n, year)) grid.cast(n.x, n.y, n.z, a);
  }

  // basipetal light accumulation
  gatherLight(grid, year) {
    const nodes = this.nodes, a = this.shadowA || 1;
    for (let idx = nodes.length - 1; idx >= 0; idx--) {
      const n = nodes[idx];
      if (!n.alive) { n.Q = 0; n.n = 0; continue; }
      let Q = 0, cnt = 0;
      if (idx > 0) {
        const s = grid.sample(n.x, n.y, n.z);
        const fol = this.isFoliage(n, year);
        n.L = Math.max(0, Math.min(1, (FULL_LIGHT - s + (fol ? a : 0)) / FULL_LIGHT));
        n.qT = (n.m < 0 && !n.tdead) ? n.L : 0;
        n.qL = (n.l === -1 && year - n.birth <= 2) ? n.L * 0.9 : 0;
        Q = n.qT + n.qL;
        if (fol) cnt = 1;
        if (n.m >= 0) { Q += nodes[n.m].Q; cnt += nodes[n.m].n; }
        if (n.l >= 0) { Q += nodes[n.l].Q; cnt += nodes[n.l].n; }
      } else {
        for (const s of n.stems) { Q += nodes[s].Q; cnt += nodes[s].n; }
      }
      n.Q = Q; n.n = cnt;
    }
    this.Q = nodes[0].Q;
    this.foliage = nodes[0].n;
    this.light = this.foliage ? this.Q / this.foliage : 0;
  }

  killSubtree(i) {
    const stack = [i];
    let count = 0;
    while (stack.length) {
      const n = this.nodes[stack.pop()];
      if (!n.alive) continue;
      n.alive = false; count++;
      if (n.m >= 0) stack.push(n.m);
      if (n.l >= 0) stack.push(n.l);
    }
    return count;
  }

  shed(year) {
    const nodes = this.nodes, thr = this.sp.shed * 0.7;
    let shed = 0;
    for (const n of nodes) {
      if (!n.alive) continue;
      if (n.i === 0) {
        n.stems = n.stems.filter(s => {
          const c = nodes[s];
          if (c.alive && c.n === 0 && year - c.birth > 2) { shed += this.killSubtree(s); return false; }
          return c.alive;
        });
        continue;
      }
      const check = (ci, isMain) => {
        const c = nodes[ci];
        if (!c.alive || year - c.birth < 2) return false;
        if (isMain && n.order === 0) return false; // never shed the leader of the trunk itself
        if (c.n === 0 || c.Q / c.n < thr) { shed += this.killSubtree(ci); return true; }
        return false;
      };
      if (n.l >= 0 && check(n.l, false)) n.l = -2; // -2: branch scar, bud spent
      if (n.m >= 0 && check(n.m, true)) { n.m = -1; n.tdead = true; }
    }
    return shed;
  }

  // acropetal resource distribution and shoot growth
  grow(grid, year, resource) {
    const sp = this.sp, nodes = this.nodes;
    // Species apical dominance is mapped into the narrow band where the Borchert-Honda
    // model behaves well (lambda ~0.5): the effect compounds at every branching point.
    const lam = 0.5 + (sp.lambda - 0.5) * 0.18;
    const requests = [];
    nodes[0].v = resource;
    const count = nodes.length;
    for (let idx = 0; idx < count; idx++) {
      const n = nodes[idx];
      if (!n.alive) continue;
      const v = n.v;
      if (idx === 0) {
        const tot = n.stems.reduce((s, c) => s + nodes[c].Q, 0) || 1;
        for (const c of n.stems) nodes[c].v = v * nodes[c].Q / tot;
        continue;
      }
      const Qm = n.m >= 0 ? nodes[n.m].Q : n.qT;
      const Ql = n.l >= 0 ? nodes[n.l].Q : n.qL;
      const den = lam * Qm + (1 - lam) * Ql;
      const vm = den > 0 ? v * lam * Qm / den : 0;
      const vl = v - vm;
      if (n.m >= 0) nodes[n.m].v = vm; else if (n.qT > 0) requests.push([n, 0, vm]);
      if (n.l >= 0) nodes[n.l].v = vl; else if (n.qL > 0) requests.push([n, 1, vl]);
    }
    let grown = 0;
    const r = this.rng;
    for (const [n, lateral, v] of requests) {
      const hf = Math.max(0.04, 1 - Math.pow(Math.max(0, n.y) / sp.maxH, 2.2));
      const nm = Math.min(sp.maxShoot, Math.floor(v * hf + r()));
      if (nm < 1) continue;
      let d;
      if (lateral) {
        const [u, w] = perpBasis([n.dx, n.dy, n.dz]);
        const ca = Math.cos(sp.branchAngle * DEG), sa = Math.sin(sp.branchAngle * DEG);
        const cp = Math.cos(n.phyl), spp = Math.sin(n.phyl);
        d = norm3([
          n.dx * ca + (u[0] * cp + w[0] * spp) * sa,
          n.dy * ca + (u[1] * cp + w[1] * spp) * sa,
          n.dz * ca + (u[2] * cp + w[2] * spp) * sa
        ]);
      } else d = [n.dx, n.dy, n.dz];
      const order = lateral ? n.order + 1 : n.order;
      const trop = order === 0 ? sp.tropUp : sp.latTrop + 0.06 / order;
      let parent = n;
      const lenScale = 0.65 + 0.35 * this.env;
      for (let m = 0; m < nm; m++) {
        const g = grid.gradient(parent.x, parent.y, parent.z);
        const gl = Math.hypot(g[0], g[1], g[2]);
        const opt = gl > 1e-4 ? [-g[0] / gl, -g[1] / gl, -g[2] / gl] : [0, 1, 0];
        d = norm3([
          d[0] + sp.photo * opt[0] + (r() - 0.5) * 0.16,
          d[1] + sp.photo * opt[1] + trop + (r() - 0.5) * 0.16,
          d[2] + sp.photo * opt[2] + (r() - 0.5) * 0.16
        ]);
        if (parent.y < 0.5 && d[1] < 0.3) { d[1] = 0.3; norm3(d); }
        const l = sp.internode * (0.85 + 0.3 * r()) * lenScale * (order === 0 ? 1.08 : 1);
        const c = this.addNode(parent.i, parent.x + d[0] * l, parent.y + d[1] * l, parent.z + d[2] * l, d[0], d[1], d[2], l, year, order);
        c.phyl = parent.phyl + GOLDEN + (r() - 0.5) * 0.3;
        c.ox = n.x; c.oy = n.y; c.oz = n.z;
        if (m === 0 && lateral) n.l = c.i; else parent.m = c.i;
        parent = c;
        grown++;
      }
    }
    return grown;
  }

  radii() {
    const nodes = this.nodes, tip = this.sp.tipR;
    for (let idx = nodes.length - 1; idx >= 0; idx--) {
      const n = nodes[idx];
      if (!n.alive) continue;
      let s = 0;
      if (idx === 0) { for (const c of n.stems) s += Math.pow(nodes[c].r, PIPE_N); }
      else {
        if (n.m >= 0 && nodes[n.m].alive) s += Math.pow(nodes[n.m].r, PIPE_N);
        if (n.l >= 0 && nodes[n.l].alive) s += Math.pow(nodes[n.l].r, PIPE_N);
      }
      // radius never shrinks: wood persists after the branches it served are shed
      n.r = Math.max(n.r, s > 0 ? Math.pow(s, 1 / PIPE_N) : tip);
    }
  }

  measure(year) {
    const sp = this.sp, nodes = this.nodes;
    let h = 0, vol = 0, cr = 0.3, fol = 0, dbhR = 0, best = 1e9;
    for (const n of nodes) {
      if (!n.alive || n.i === 0) continue;
      if (n.y > h) h = n.y;
      vol += Math.PI * n.r * n.r * n.len;
      const dx = n.x - this.x, dz = n.z - this.z;
      const hd = Math.hypot(dx, dz);
      if (hd > cr) cr = hd;
      if (this.isFoliage(n, year)) fol++;
      if (n.order === 0 && Math.abs(n.y - 1.3) < best) { best = Math.abs(n.y - 1.3); dbhR = n.r; }
    }
    if (h < 1.3) dbhR = nodes[0].r;
    const biomass = vol * sp.density * 1.25;
    const leafArea = fol * sp.leaves * sp.leafSize * sp.leafSize * 0.6;
    const age = year - this.planted;
    let yieldKg = 0;
    if (sp.food && !this.dead && age >= sp.fruitAge)
      yieldKg = 3 * fol * sp.leaves * sp.yieldPerLeaf * this.env * Math.min(1, (age - sp.fruitAge + 1) / 4);
    Object.assign(this.stats, {
      height: h, dbh: dbhR * 200, biomass, co2: biomass * 0.47 * 3.667, canopyR: cr,
      rootR: 0.6 + cr * 1.35, leafArea, yield: yieldKg, age, foliage: fol, nodes: nodes.length
    });
  }

  compact() {
    // Re-index living nodes so dead wood doesn't accumulate in memory.
    const nodes = this.nodes;
    const dead = nodes.reduce((s, n) => s + (n.alive ? 0 : 1), 0);
    if (dead < 400 && dead < nodes.length * 0.3) return;
    const map = new Int32Array(nodes.length).fill(-1);
    const out = [];
    for (const n of nodes) if (n.alive) { map[n.i] = out.length; out.push(n); }
    for (const n of out) {
      n.i = map[n.i];
      n.parent = n.parent >= 0 ? map[n.parent] : -1;
      n.m = n.m >= 0 ? map[n.m] : n.m;
      n.l = n.l >= 0 ? map[n.l] : n.l;
      if (n.stems) n.stems = n.stems.map(s => map[s]).filter(s => s >= 0);
    }
    this.nodes = out;
  }
}

// --------------------------------------------------------------- forest

export class Forest {
  constructor(site, opts = {}) {
    this.site = site;
    this.grid = new ShadowGrid();
    this.grid.setSun(site.sunMean);
    this.trees = [];
    this.year = 0;
    this.scenario = opts.scenario || 0; // +°C warming
    this.seed = opts.seed || 1;
    this.rng = mulberry(this.seed);
    this.history = [];
    this.events = [];
    this.network = [];
    this.lightMap = new Float32Array(NX * NZ).fill(1);
    this.nBase = Math.max(0.3, Math.min(1, (site.soil.nitrogen || 1.5) / 2.5));
    this.firsts = new Set();
    this.weatherOffset = 0;
    this.removedCO2 = 0;
  }

  event(type, text, treeId = null) { this.events.push({ year: this.year, type, text, treeId }); }

  plant(speciesId, x, z) {
    const sp = SPECIES.find(s => s.id === speciesId);
    if (!sp) return null;
    if (Math.abs(x) > PLOT / 2 - 1 || Math.abs(z) > PLOT / 2 - 1) return null;
    for (const t of this.trees) if (!t.dead && Math.hypot(t.x - x, t.z - z) < 0.7) return null;
    const t = new Tree(sp, x, z, this.year, Math.floor(this.rng() * 1e9));
    this.trees.push(t);
    t.measure(this.year);
    return t;
  }

  remove(id) {
    const t = this.trees.find(t => t.id === id);
    if (!t) return;
    this.trees = this.trees.filter(x => x !== t);
    this.event('cut', `${t.sp.name} #${t.id} was felled (${t.stats.co2.toFixed(0)} kg CO₂ stored in its wood)`, t.id);
  }

  clear() { this.trees = []; this.year = 0; this.history = []; this.events = []; this.network = []; this.firsts.clear(); this.lightMap.fill(1); }

  weather() {
    const recs = this.site.climate.records;
    const r = recs[(this.year + this.weatherOffset) % recs.length];
    const dT = this.scenario;
    return {
      ...r, source: r.year,
      gdd: r.gdd + dT * 290, minT: r.minT + dT, warmest: r.warmest + dT, meanT: r.meanT + dT,
      precip: r.precip * Math.max(0.5, 1 - 0.035 * dT)
    };
  }

  step() {
    const year = ++this.year;
    const wx = this.weather();
    this.wx = wx;
    const norm = this.site.norm;
    const live = this.trees.filter(t => !t.dead);

    // ---- weather events
    if (wx.precip < norm.precip * 0.72) this.event('drought', `Drought year: ${Math.round(wx.precip)} mm rain, ${Math.round((1 - wx.precip / norm.precip) * 100)}% below normal (weather of ${wx.source})`);
    else if (wx.precip > norm.precip * 1.3) this.event('wet', `Wet year: ${Math.round(wx.precip)} mm rain (weather of ${wx.source})`);

    // ---- frost damage
    for (const t of live) {
      const d = t.sp.minT - wx.minT;
      if (d <= 0) continue;
      if (d > 12) { this.killTree(t, `killed by ${wx.minT.toFixed(0)}°C frost`); continue; }
      const cutoff = d > 6 ? year - 3 : year - 1;
      let k = 0;
      for (const n of t.nodes) if (n.alive && n.i > 0 && n.birth >= cutoff && n.order > 0) k += t.killSubtree(n.i);
      t.frost = d;
      if (k > 0) this.event('frost', `${wx.minT.toFixed(0)}°C frost damaged ${t.sp.name} #${t.id} (hardy to ${t.sp.minT}°C)`, t.id);
    }

    // ---- light competition
    const grid = this.grid;
    grid.clear();
    for (const t of this.trees) if (!t.dead) t.castShadow(grid, year);
    for (const t of this.trees) if (!t.dead) { t.gatherLight(grid, year); }
    let shedTotal = 0;
    for (const t of this.trees) if (!t.dead) { shedTotal += t.shed(year); t.gatherLight(grid, year); }

    // ---- below-ground: water, nitrogen, allelopathy
    this.soilProcesses(wx);

    // ---- mycorrhizal network carbon transfer
    this.mycorrhiza();

    // ---- growth
    let grown = 0;
    for (const t of this.trees) {
      if (t.dead) continue;
      const suit = suitability(t.sp, { minT: Infinity, gdd: wx.gdd, warmest: wx.warmest, precip: 1e9, ph: this.site.soil.ph }).score;
      t.climate = Math.max(0.12, suit);
      t.env = t.climate * t.water * t.nitro * (1 - 0.45 * t.jugl) * (t.frost ? 0.7 : 1) * t.sp.vigor;
      t.frost = 0;
      const radiation = Math.max(0.7, Math.min(1.25, (wx.rad || 4500) / 4500));
      const Qeff = Math.max(0, t.Q + t.netFlow);
      grown += t.grow(grid, year, ALPHA * Qeff * t.env * radiation);
      t.radii();
      t.compact();
    }

    // ---- mortality & measurement
    for (const t of this.trees) {
      if (t.dead) continue;
      t.measure(year);
      if (t.stats.foliage === 0 && year - t.planted > 1) { this.killTree(t, 'lost all foliage'); continue; }
      if (t.light < 0.08 && year - t.planted > 2) t.lowLightYears++; else t.lowLightYears = 0;
      if (t.lowLightYears >= 3) this.killTree(t, 'shaded out by the canopy above');
      if (t.water < 0.3 && t.sp.water > wx.precip) { t.droughtYears = (t.droughtYears || 0) + 1; if (t.droughtYears >= 3) this.killTree(t, 'died of chronic drought stress'); }
      else t.droughtYears = 0;
      const age = year - t.planted;
      if (!t.dead && t.sp.food && age === t.sp.fruitAge && !this.firsts.has('h' + t.id))
      { this.firsts.add('h' + t.id); this.event('harvest', `First harvest: ${t.sp.name} #${t.id} bears ${t.sp.food}`, t.id); }
    }
    // remove snags 3 years after death
    this.trees = this.trees.filter(t => !t.dead || year - t.deathYear < 3);

    grid.groundLight(this.lightMap);
    this.record(wx, grown, shedTotal);
    return this.snapshot();
  }

  killTree(t, cause) {
    if (t.dead) return;
    t.dead = true; t.deathYear = this.year; t.cause = cause;
    for (const n of t.nodes) if (n.alive && n.i > 0 && n.r < 0.012) n.alive = false; // twigs fall
    this.event('death', `${t.sp.name} #${t.id} ${cause}`, t.id);
  }

  soilProcesses(wx) {
    const live = this.trees.filter(t => !t.dead);
    const N = WN * WN;
    const supply = wx.precip * 0.55 * this.site.whc;               // litres per m² per year usable by trees
    const claim = new Float32Array(N), nfix = new Float32Array(N), jug = new Float32Array(N);
    const zones = [];
    const pet = Math.sqrt(Math.max(300, wx.gdd) / 2000);
    for (const t of live) {
      const R = t.stats.rootR;
      const demand = Math.max(1, t.stats.leafArea * 260 * pet);
      const cells = [];
      let wsum = 0;
      const i0 = Math.floor((t.x - R + PLOT / 2) / WCELL), i1 = Math.floor((t.x + R + PLOT / 2) / WCELL);
      const k0 = Math.floor((t.z - R + PLOT / 2) / WCELL), k1 = Math.floor((t.z + R + PLOT / 2) / WCELL);
      for (let k = Math.max(0, k0); k <= Math.min(WN - 1, k1); k++)
        for (let i = Math.max(0, i0); i <= Math.min(WN - 1, i1); i++) {
          const cx = (i + 0.5) * WCELL - PLOT / 2, cz = (k + 0.5) * WCELL - PLOT / 2;
          const d = Math.hypot(cx - t.x, cz - t.z);
          if (d > R) continue;
          const w = 1 - 0.7 * d / R;
          cells.push(k * WN + i, w); wsum += w;
        }
      zones.push({ t, cells, wsum, demand });
      for (let c = 0; c < cells.length; c += 2) {
        const id = cells[c], w = cells[c + 1];
        claim[id] += demand * w / wsum;
        if (t.sp.nfix) nfix[id] += 0.35 * w * Math.min(1, t.stats.leafArea / 20 + 0.2);
        if (t.sp.juglone) jug[id] += w * Math.min(1, t.stats.biomass / 150);
      }
    }
    let used = 0;
    for (const z of zones) {
      let got = 0, nsum = 0, jsum = 0;
      for (let c = 0; c < z.cells.length; c += 2) {
        const id = z.cells[c], w = z.cells[c + 1];
        const my = z.demand * w / z.wsum;
        const cellSupply = supply * WCELL * WCELL;
        got += claim[id] > cellSupply ? my * cellSupply / claim[id] : my;
        nsum += Math.min(1, this.nBase + (z.t.sp.nfix ? 0 : nfix[id])) * w;
        jsum += (z.t.sp.juglone ? 0 : jug[id]) * w;
      }
      const ratio = Math.min(1, got / z.demand);
      z.t.waterSupplied = got;
      z.t.waterDemand = z.demand;
      z.t.water = 0.25 + 0.75 * Math.pow(ratio, 0.7);
      z.t.nitro = 0.72 + 0.28 * (z.wsum ? nsum / z.wsum : this.nBase);
      const jl = z.t.sp.juglSens ? Math.min(1, z.wsum ? jsum / z.wsum : 0) : 0;
      if (jl > 0.15 && !this.firsts.has('j' + z.t.id)) { this.firsts.add('j' + z.t.id); this.event('juglone', `Juglone from Black Walnut roots is suppressing ${z.t.sp.name} #${z.t.id}`, z.t.id); }
      if (z.t.sp.nfix === false && z.wsum && nsum / z.wsum > this.nBase + 0.1 && !this.firsts.has('n' + z.t.id)) { this.firsts.add('n' + z.t.id); this.event('nitrogen', `${z.t.sp.name} #${z.t.id} is now fed by fixed nitrogen from a neighbour`, z.t.id); }
      z.t.jugl = jl;
      used += got;
    }
    this.waterUsed = used / 1000; // m³
  }

  mycorrhiza() {
    const live = this.trees.filter(t => !t.dead);
    const compat = (a, b) => a === b || a === 'BOTH' || b === 'BOTH';
    for (const t of live) t.netFlow = 0;
    const edges = [];
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      if (!compat(a.sp.myco, b.sp.myco)) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      const reach = a.stats.rootR + b.stats.rootR;
      if (d >= reach) continue;
      const overlap = Math.min(1, (reach - d) / Math.min(a.stats.rootR, b.stats.rootR) / 2);
      const ca = a.foliage ? a.Q / a.foliage : 0, cb = b.foliage ? b.Q / b.foliage : 0;
      // carbon moves down the source-sink gradient, from well-lit to shaded trees
      const flow = 0.8 * overlap * (ca - cb) * Math.min(a.Q, b.Q);
      a.netFlow -= flow; b.netFlow += flow;
      edges.push({ a: a.id, b: b.id, ax: a.x, az: a.z, bx: b.x, bz: b.z, flow: flow * CARBON_PER_Q, overlap,
        guild: a.sp.myco === 'BOTH' ? b.sp.myco : a.sp.myco });
    }
    this.network = edges;
    const total = edges.reduce((s, e) => s + Math.abs(e.flow), 0);
    this.netTotal = total;
    if (edges.length >= 3 && !this.firsts.has('net')) { this.firsts.add('net'); this.event('network', `A common mycorrhizal network formed: ${edges.length} root-to-root fungal links`); }
    if (total > 2 && !this.firsts.has('net2')) {
      this.firsts.add('net2');
      const top = edges.slice().sort((x, y) => Math.abs(y.flow) - Math.abs(x.flow))[0];
      const src = top.flow > 0 ? top.a : top.b, dst = top.flow > 0 ? top.b : top.a;
      const n = id => { const t = live.find(t => t.id === id); return `${t.sp.name} #${t.id}`; };
      this.event('network', `Fungal network now moves ${total.toFixed(1)} kg C/yr. Largest flow: ${n(src)} → shaded ${n(dst)}`);
    }
  }

  record(wx, grown, shed) {
    const live = this.trees.filter(t => !t.dead);
    let co2 = 0, food = 0, wild = 0, la = 0, biomass = 0;
    const bySp = {};
    const layers = new Set();
    for (const t of live) {
      co2 += t.stats.co2; biomass += t.stats.biomass; la += t.stats.leafArea;
      if (t.sp.food && t.sp.food.includes('wildlife')) wild += t.stats.yield; else food += t.stats.yield;
      bySp[t.sp.id] = (bySp[t.sp.id] || 0) + Math.max(1, t.stats.biomass);
      layers.add(t.sp.layer);
    }
    const tot = Object.values(bySp).reduce((a, b) => a + b, 0) || 1;
    let H = 0;
    for (const v of Object.values(bySp)) { const p = v / tot; H -= p * Math.log(p); }
    let shaded = 0;
    for (let i = 0; i < this.lightMap.length; i++) if (this.lightMap[i] < 0.7) shaded++;
    const prev = this.history[this.history.length - 1];
    this.history.push({
      year: this.year, co2, food, wild, biomass, leafArea: la, lai: la / (PLOT * PLOT),
      water: this.waterUsed || 0, canopy: shaded / this.lightMap.length,
      shannon: H, species: Object.keys(bySp).length, layers: layers.size, trees: live.length,
      network: this.netTotal || 0, links: this.network.length, seq: prev ? co2 - prev.co2 : co2,
      precip: wx.precip, gdd: wx.gdd, minT: wx.minT, wxYear: wx.source, grown, shed
    });
  }

  // --------------------------------------------------------------- geometry export

  snapshot() {
    const year = this.year;
    const B = [], Bg = [], Bi = [];          // branch matrices, grow (ox,oy,oz,birth), info (species, rand, taper, dead)
    const L = [], Lc = [], La = [], Lg = [], Li = []; // leaves: matrix, color, autumn, grow, info(rand, deciduous, type, _)
    const F = [], Fc = [], Fi = [];          // fruits: matrix, color, info(rand, birthVisible)
    const Bl = [], Blc = [], Bli = [];       // blossoms
    const R = [], Ri = [];                   // roots
    const m = new Float32Array(16);
    const pushMat = (arr, ox, oy, oz, X, Y, Z) => {
      arr.push(X[0], X[1], X[2], 0, Y[0], Y[1], Y[2], 0, Z[0], Z[1], Z[2], 0, ox, oy, oz, 1);
    };
    const cyl = (arr, x0, y0, z0, x1, y1, z1, r) => {
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
      const len = Math.hypot(dx, dy, dz) || 1e-4;
      const d = [dx / len, dy / len, dz / len];
      const [u, w] = perpBasis(d);
      pushMat(arr, x0, y0, z0, [u[0] * r, u[1] * r, u[2] * r], [d[0] * len, d[1] * len, d[2] * len], [w[0] * r, w[1] * r, w[2] * r]);
    };
    const leafBudget = 300000;
    const live = this.trees.filter(t => !t.dead);
    const totalFol = live.reduce((s, t) => s + (t.stats.foliage || 0) * t.sp.leaves * LEAF_MULT * 1.9, 0);
    const leafScale = Math.min(1, leafBudget / Math.max(1, totalFol));

    for (const t of this.trees) {
      const sp = t.sp, nodes = t.nodes, r = mulberry(t.id * 7919 + year * 31);
      const leafC = color(sp.leaf), autC = color(sp.autumn);
      const fruitC = sp.fruit ? color(sp.fruit) : null, blossomC = sp.blossom ? color(sp.blossom) : null;
      const age = year - t.planted;
      const fruits = !t.dead && sp.fruit && age >= sp.fruitAge;
      const blossoms = !t.dead && sp.blossom && age >= sp.fruitAge - 1;
      const fruitP = 0.35 * Math.min(1, t.env + 0.2);
      // per-tree colour individuality, so crowns of one species aren't clones
      const tj = 0.9 + 0.2 * r(), th = (r() - 0.5) * 0.1;
      const spurAge = sp.leafYears + (sp.leafType === 2 ? 0 : 3);
      const twigR = sp.tipR * 3.5;
      for (const n of nodes) {
        if (!n.alive || n.i === 0) continue;
        const p = nodes[n.parent];
        const r1 = n.m >= 0 && nodes[n.m].alive ? nodes[n.m].r : n.r * 0.75;
        cyl(B, p.x, p.y, p.z, n.x, n.y, n.z, n.r * BARK_VIS);
        Bg.push(n.ox, n.oy, n.oz, n.birth);
        Bi.push(sp.index, n.rand, Math.min(1, r1 / n.r), t.dead ? 1 : 0);
        if (t.dead) continue;
        const fol = t.isFoliage(n, year);
        const spur = !fol && year - n.birth <= spurAge && n.r < twigR;
        if (!fol && !spur) continue;
        // leaves (spurs: short shoots on 2–4 year old wood keep a rosette of leaves)
        const cnt = Math.max(1, Math.round(sp.leaves * LEAF_MULT * leafScale * (spur ? 0.55 : 1) * (0.7 + 0.6 * r())));
        const d = [n.dx, n.dy, n.dz];
        const [u, w] = perpBasis(d);
        for (let k = 0; k < cnt; k++) {
          const tt = 0.25 + 0.75 * r();
          const ang = n.phyl + k * GOLDEN + r() * 0.6;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const out = [u[0] * ca + w[0] * sa, u[1] * ca + w[1] * sa, u[2] * ca + w[2] * sa];
          const spread = sp.internode * (spur ? 0.7 : 0.55);
          const px = p.x + (n.x - p.x) * tt + (r() - 0.5) * spread, py = p.y + (n.y - p.y) * tt + (r() - 0.5) * spread * 0.6, pz = p.z + (n.z - p.z) * tt + (r() - 0.5) * spread;
          const needle = sp.leafType === 2;
          // leaf axis: outward + along shoot, drooping slightly
          const Y = norm3([out[0] * 0.9 + d[0] * (needle ? 0.9 : 0.5), out[1] * 0.9 + d[1] * 0.5 - 0.25 + (needle ? 0.3 : 0), out[2] * 0.9 + d[2] * 0.5]);
          let Nn = norm3([-Y[0] * Y[1], 1 - Y[1] * Y[1], -Y[2] * Y[1]]);
          const roll = (r() - 0.5) * 1.2;
          const X = norm3([Y[1] * Nn[2] - Y[2] * Nn[1], Y[2] * Nn[0] - Y[0] * Nn[2], Y[0] * Nn[1] - Y[1] * Nn[0]]);
          const cr = Math.cos(roll), sr = Math.sin(roll);
          const X2 = [X[0] * cr + Nn[0] * sr, X[1] * cr + Nn[1] * sr, X[2] * cr + Nn[2] * sr];
          const Z2 = [Nn[0] * cr - X[0] * sr, Nn[1] * cr - X[1] * sr, Nn[2] * cr - X[2] * sr];
          const s = sp.leafSize * LEAF_SIZE * (0.75 + 0.5 * r()) * (0.7 + 0.3 * t.env);
          pushMat(L, px, py, pz, [X2[0] * s, X2[1] * s, X2[2] * s], [Y[0] * s, Y[1] * s, Y[2] * s], [Z2[0] * s, Z2[1] * s, Z2[2] * s]);
          const j = (0.85 + 0.3 * r()) * tj, hue = (r() - 0.5) * 0.08 + th;
          // self-shading: leaves deep in the crown (low light) are darker and bluer
          const shade = (0.55 + 0.45 * Math.min(1, n.L)) * (spur ? 0.88 : 1);
          Lc.push(leafC[0] * j * shade * (1 + hue), leafC[1] * j * shade * (1 + hue * 0.3), leafC[2] * j * shade * (1 - hue) * (1.12 - 0.12 * shade));
          const aj = 0.8 + 0.4 * r();
          La.push(autC[0] * aj, autC[1] * aj, autC[2] * aj);
          Lg.push(n.ox, n.oy, n.oz, n.birth);
          Li.push(r(), sp.deciduous ? 1 : 0, sp.leafType, sp.index);
        }
        if (fruits && r() < fruitP) {
          const fs = sp.fruitSize * (0.8 + 0.4 * r());
          const fx = n.x + (r() - 0.5) * 0.1, fy = n.y - fs * 1.4, fz = n.z + (r() - 0.5) * 0.1;
          pushMat(F, fx, fy, fz, [fs, 0, 0], [0, fs * 1.05, 0], [0, 0, fs]);
          Fc.push(...fruitC);
          Fi.push(r(), sp.index, 0, 0);
        }
        if (blossoms && r() < 0.55) {
          const nb = 1 + Math.floor(r() * 2);
          for (let b = 0; b < nb; b++) {
            const bs = 0.045 + r() * 0.03;
            const bx = n.x + (r() - 0.5) * 0.15, by = n.y + (r() - 0.3) * 0.1, bz = n.z + (r() - 0.5) * 0.15;
            const Y = norm3([r() - 0.5, 0.6 + r(), r() - 0.5]);
            const [bu, bw] = perpBasis(Y);
            pushMat(Bl, bx, by, bz, [bu[0] * bs, bu[1] * bs, bu[2] * bs], [bw[0] * bs, bw[1] * bs, bw[2] * bs], [Y[0] * bs, Y[1] * bs, Y[2] * bs]);
            const pj = 0.9 + 0.1 * r();
            Blc.push(blossomC[0] * pj, blossomC[1] * pj, blossomC[2] * pj);
            Bli.push(r(), sp.index, 0, 0);
          }
        }
      }
      this.roots(t, R, Ri, cyl);
    }

    const trees = this.trees.map(t => ({
      id: t.id, species: t.sp.id, x: t.x, z: t.z, dead: t.dead, cause: t.cause, planted: t.planted,
      light: t.light, water: t.water, nitro: t.nitro, climate: t.climate, env: t.env, jugl: t.jugl,
      netFlow: t.netFlow * CARBON_PER_Q, waterSupplied: t.waterSupplied || 0, ...t.stats
    }));
    const f32 = a => new Float32Array(a);
    return {
      year,
      branches: { mat: f32(B), grow: f32(Bg), info: f32(Bi) },
      leaves: { mat: f32(L), color: f32(Lc), autumn: f32(La), grow: f32(Lg), info: f32(Li) },
      fruits: { mat: f32(F), color: f32(Fc), info: f32(Fi) },
      blossoms: { mat: f32(Bl), color: f32(Blc), info: f32(Bli) },
      roots: { mat: f32(R), info: f32(Ri) },
      light: this.lightMap.slice(),
      network: this.network,
      trees, history: this.history, events: this.events.slice(-60), wx: this.wx || null
    };
  }

  roots(t, R, Ri, cyl) {
    // Deterministic procedural root architecture scaled to the tree's current root zone.
    const sp = t.sp, r = mulberry(t.id * 104729);
    const age = this.year - t.planted;
    const spread = t.stats.rootR * 0.95;
    const depth = sp.rootDepth * Math.min(1, 0.25 + age / 14);
    const r0 = Math.max(0.01, t.nodes[0].r * 0.75);
    const segLen = 0.3;
    const grow = (x, y, z, d, len, rad, level) => {
      let px = x, py = y, pz = z;
      const steps = Math.max(1, Math.floor(len / segLen));
      for (let s = 0; s < steps; s++) {
        d = norm3([d[0] + (r() - 0.5) * 0.5, d[1] + (r() - 0.5) * 0.3 - 0.06 * (level + 1), d[2] + (r() - 0.5) * 0.5]);
        let nx = px + d[0] * segLen, ny = py + d[1] * segLen, nz = pz + d[2] * segLen;
        if (ny > -0.04) { ny = -0.04; d[1] = -Math.abs(d[1]) * 0.5; }
        if (ny < -depth) { ny = -depth; d[1] = Math.abs(d[1]) * 0.2; }
        const rr = rad * (1 - s / (steps + 1)) + 0.003;
        cyl(R, px, py, pz, nx, ny, nz, rr);
        Ri.push(sp.index, r(), 0.85, level);
        px = nx; py = ny; pz = nz;
        if (level < 3 && r() < 0.28 && len * (1 - s / steps) > 0.5) {
          const [u, w] = perpBasis(d);
          const a = r() * Math.PI * 2;
          const bd = norm3([d[0] + (u[0] * Math.cos(a) + w[0] * Math.sin(a)) * 0.9, d[1] - 0.2, d[2] + (u[2] * Math.cos(a) + w[2] * Math.sin(a)) * 0.9]);
          grow(px, py, pz, bd, len * (1 - s / steps) * (0.4 + 0.3 * r()), rr * 0.6, level + 1);
        }
      }
    };
    const mains = 5 + Math.floor(r() * 3);
    for (let i = 0; i < mains; i++) {
      const a = (i / mains) * Math.PI * 2 + r() * 0.6;
      grow(t.x, -0.05, t.z, [Math.cos(a), -0.35 - r() * 0.4, Math.sin(a)], spread * (0.7 + 0.4 * r()), r0, 0);
    }
    if (sp.taproot) grow(t.x, -0.05, t.z, [0, -1, 0], depth * 0.9, r0 * 0.9, 1);
  }
}

export const GRID = { PLOT, CELL, NX, NZ, NY };
