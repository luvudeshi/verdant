// Verdant species library.
// Each species is a parameter set for the self-organizing tree model
// (Palubicki et al., SIGGRAPH 2009) plus ecological traits used by the
// forest-scale simulation (climate envelope, mycorrhizal guild, nitrogen
// fixation, allelopathy, yield). Values are approximations drawn from
// forestry and horticulture literature, tuned for plausible 1-30 year growth.

export const LEAF = { BROAD: 0, LOBED: 1, NEEDLE: 2, SLENDER: 3 };

export const SPECIES = [
  {
    id: 'oak', name: 'English Oak', latin: 'Quercus robur', layer: 'canopy', icon: '🌳',
    internode: 0.4, branchAngle: 48, lambda: 0.55, tropUp: 0.22, latTrop: 0.05, photo: 0.35, maxShoot: 3, shed: 0.2,
    maxH: 24, tipR: 0.0068, density: 720, stems: 1, vigor: 0.9,
    leafType: LEAF.LOBED, leafSize: 0.15, leaves: 6, leafYears: 1, deciduous: true,
    leaf: '#4f7a2a', autumn: '#a0522d', bark: '#5b4a3a',
    blossom: null, fruit: '#7a5a2a', fruitSize: 0.03, yieldPerLeaf: 0.0009, fruitAge: 12, food: 'acorns (wildlife)',
    myco: 'ECM', nfix: false, juglone: false, juglSens: false,
    minT: -35, gdd: 1100, maxWarm: 31, water: 600, ph: [4.5, 8.0], rootDepth: 3.2, taproot: true,
    blurb: 'Keystone canopy species. Supports more wildlife than almost any other tree.'
  },
  {
    id: 'chestnut', name: 'Sweet Chestnut', latin: 'Castanea sativa', layer: 'canopy', icon: '🌰',
    internode: 0.42, branchAngle: 50, lambda: 0.55, tropUp: 0.2, latTrop: 0.04, photo: 0.35, maxShoot: 3, shed: 0.2,
    maxH: 24, tipR: 0.0068, density: 560, stems: 1, vigor: 1.0,
    leafType: LEAF.SLENDER, leafSize: 0.2, leaves: 5, leafYears: 1, deciduous: true,
    leaf: '#4d7a26', autumn: '#c8a03c', bark: '#5a4636',
    blossom: '#efe7a8', fruit: '#6b3f1a', fruitSize: 0.045, yieldPerLeaf: 0.0035, fruitAge: 5, food: 'chestnuts',
    myco: 'ECM', nfix: false, juglone: false, juglSens: false,
    minT: -25, gdd: 1500, maxWarm: 31, water: 700, ph: [4.5, 6.8], rootDepth: 2.6, taproot: true,
    blurb: 'The "bread tree": staple carbohydrate crop of European food forests.'
  },
  {
    id: 'walnut', name: 'Black Walnut', latin: 'Juglans nigra', layer: 'canopy', icon: '🌰',
    internode: 0.45, branchAngle: 56, lambda: 0.5, tropUp: 0.22, latTrop: 0.03, photo: 0.3, maxShoot: 3, shed: 0.24,
    maxH: 24, tipR: 0.007, density: 610, stems: 1, vigor: 0.95,
    leafType: LEAF.SLENDER, leafSize: 0.22, leaves: 5, leafYears: 1, deciduous: true,
    leaf: '#5a8a2c', autumn: '#d4b437', bark: '#3d3029',
    blossom: null, fruit: '#4a5d23', fruitSize: 0.05, yieldPerLeaf: 0.0035, fruitAge: 7, food: 'walnuts',
    myco: 'AM', nfix: false, juglone: true, juglSens: false,
    minT: -33, gdd: 1600, maxWarm: 34, water: 750, ph: [6.0, 8.0], rootDepth: 3.0, taproot: true,
    blurb: 'Valuable nuts and timber, but its roots exude juglone, which suppresses sensitive neighbours.'
  },
  {
    id: 'pine', name: 'Scots Pine', latin: 'Pinus sylvestris', layer: 'canopy', icon: '🌲',
    internode: 0.34, branchAngle: 78, lambda: 0.8, tropUp: 0.5, latTrop: -0.02, photo: 0.2, maxShoot: 3, shed: 0.24,
    maxH: 22, tipR: 0.006, density: 510, stems: 1, vigor: 0.9,
    leafType: LEAF.NEEDLE, leafSize: 0.16, leaves: 6, leafYears: 3, deciduous: false,
    leaf: '#2f5232', autumn: '#2f5232', bark: '#8a5a3c',
    blossom: null, fruit: null, fruitSize: 0, yieldPerLeaf: 0, fruitAge: 99, food: null,
    myco: 'ECM', nfix: false, juglone: false, juglSens: true,
    minT: -45, gdd: 600, maxWarm: 27, water: 450, ph: [4.0, 7.0], rootDepth: 2.4, taproot: true,
    blurb: 'Hardy evergreen pioneer. Hosts vast ectomycorrhizal networks.'
  },
  {
    id: 'birch', name: 'Silver Birch', latin: 'Betula pendula', layer: 'canopy', icon: '🌳',
    internode: 0.36, branchAngle: 36, lambda: 0.62, tropUp: 0.32, latTrop: -0.12, photo: 0.4, maxShoot: 4, shed: 0.3,
    maxH: 19, tipR: 0.0058, density: 640, stems: 1, vigor: 1.2,
    leafType: LEAF.BROAD, leafSize: 0.08, leaves: 6, leafYears: 1, deciduous: true,
    leaf: '#6a9a3a', autumn: '#e8c64a', bark: '#e9e5dc',
    blossom: null, fruit: null, fruitSize: 0, yieldPerLeaf: 0, fruitAge: 99, food: null,
    myco: 'ECM', nfix: false, juglone: false, juglSens: false,
    minT: -45, gdd: 600, maxWarm: 26, water: 500, ph: [4.0, 7.0], rootDepth: 1.4, taproot: false,
    blurb: 'Fast, light-hungry pioneer. Nurses slower trees, then gives way to them.'
  },
  {
    id: 'alder', name: 'Black Alder', latin: 'Alnus glutinosa', layer: 'canopy', icon: '🌳',
    internode: 0.38, branchAngle: 42, lambda: 0.62, tropUp: 0.3, latTrop: 0.02, photo: 0.35, maxShoot: 4, shed: 0.24,
    maxH: 17, tipR: 0.006, density: 530, stems: 1, vigor: 1.15,
    leafType: LEAF.BROAD, leafSize: 0.1, leaves: 5, leafYears: 1, deciduous: true,
    leaf: '#3f6b2a', autumn: '#6b7a2a', bark: '#4a4038',
    blossom: null, fruit: null, fruitSize: 0, yieldPerLeaf: 0, fruitAge: 99, food: null,
    myco: 'BOTH', nfix: true, juglone: false, juglSens: false,
    minT: -35, gdd: 800, maxWarm: 29, water: 800, ph: [4.5, 8.0], rootDepth: 1.8, taproot: false,
    blurb: 'Nitrogen fixer (Frankia symbiosis). Fertilises the whole guild around it.'
  },
  {
    id: 'apple', name: 'Apple', latin: 'Malus domestica', layer: 'subcanopy', icon: '🍎',
    internode: 0.28, branchAngle: 58, lambda: 0.45, tropUp: 0.14, latTrop: 0.0, photo: 0.35, maxShoot: 3, shed: 0.2,
    maxH: 7, tipR: 0.0062, density: 700, stems: 1, vigor: 1.0,
    leafType: LEAF.BROAD, leafSize: 0.09, leaves: 5, leafYears: 1, deciduous: true,
    leaf: '#5d8a34', autumn: '#c79a2c', bark: '#5e4b3c',
    blossom: '#ffe1ea', fruit: '#c8282d', fruitSize: 0.075, yieldPerLeaf: 0.011, fruitAge: 3, food: 'apples',
    myco: 'AM', nfix: false, juglone: false, juglSens: true,
    minT: -35, gdd: 1000, maxWarm: 31, water: 650, ph: [5.5, 7.5], rootDepth: 1.6, taproot: false,
    blurb: 'Classic sub-canopy fruit tree. Spring blossom feeds early pollinators.'
  },
  {
    id: 'cherry', name: 'Sweet Cherry', latin: 'Prunus avium', layer: 'subcanopy', icon: '🍒',
    internode: 0.34, branchAngle: 46, lambda: 0.56, tropUp: 0.24, latTrop: 0.02, photo: 0.35, maxShoot: 3, shed: 0.22,
    maxH: 11, tipR: 0.0062, density: 600, stems: 1, vigor: 1.05,
    leafType: LEAF.BROAD, leafSize: 0.11, leaves: 5, leafYears: 1, deciduous: true,
    leaf: '#4e7d2e', autumn: '#c0392b', bark: '#6b3a34',
    blossom: '#ffd3e2', fruit: '#8b0a1a', fruitSize: 0.03, yieldPerLeaf: 0.0045, fruitAge: 4, food: 'cherries',
    myco: 'AM', nfix: false, juglone: false, juglSens: false,
    minT: -30, gdd: 1000, maxWarm: 30, water: 600, ph: [6.0, 7.5], rootDepth: 1.6, taproot: false,
    blurb: 'Spectacular blossom, sweet fruit, and fiery autumn colour.'
  },
  {
    id: 'fig', name: 'Common Fig', latin: 'Ficus carica', layer: 'subcanopy', icon: '🫒',
    internode: 0.3, branchAngle: 52, lambda: 0.42, tropUp: 0.1, latTrop: 0.0, photo: 0.3, maxShoot: 3, shed: 0.2,
    maxH: 7, tipR: 0.0075, density: 500, stems: 2, vigor: 1.0,
    leafType: LEAF.LOBED, leafSize: 0.22, leaves: 3, leafYears: 1, deciduous: true,
    leaf: '#4b7a2e', autumn: '#b8a33a', bark: '#8d8478',
    blossom: null, fruit: '#5b2a4a', fruitSize: 0.05, yieldPerLeaf: 0.01, fruitAge: 2, food: 'figs',
    myco: 'AM', nfix: false, juglone: false, juglSens: false,
    minT: -10, gdd: 2200, maxWarm: 39, water: 500, ph: [6.0, 8.0], rootDepth: 2.0, taproot: false,
    blurb: 'Drought-tolerant Mediterranean fruit with huge lobed leaves.'
  },
  {
    id: 'orange', name: 'Sweet Orange', latin: 'Citrus × sinensis', layer: 'subcanopy', icon: '🍊',
    internode: 0.26, branchAngle: 46, lambda: 0.46, tropUp: 0.15, latTrop: 0.0, photo: 0.3, maxShoot: 3, shed: 0.18,
    maxH: 8, tipR: 0.0058, density: 700, stems: 1, vigor: 1.0,
    leafType: LEAF.BROAD, leafSize: 0.1, leaves: 6, leafYears: 2, deciduous: false,
    leaf: '#2e5e22', autumn: '#2e5e22', bark: '#5a5040',
    blossom: '#fffaf0', fruit: '#f39c12', fruitSize: 0.08, yieldPerLeaf: 0.009, fruitAge: 3, food: 'oranges',
    myco: 'AM', nfix: false, juglone: false, juglSens: false,
    minT: -4, gdd: 3000, maxWarm: 41, water: 1000, ph: [5.5, 7.5], rootDepth: 1.5, taproot: false,
    blurb: 'Evergreen subtropical fruit. Fragrant blossom and fruit at the same time.'
  },
  {
    id: 'mango', name: 'Mango', latin: 'Mangifera indica', layer: 'canopy', icon: '🥭',
    internode: 0.4, branchAngle: 52, lambda: 0.5, tropUp: 0.2, latTrop: 0.0, photo: 0.3, maxShoot: 3, shed: 0.18,
    maxH: 20, tipR: 0.0068, density: 650, stems: 1, vigor: 1.0,
    leafType: LEAF.SLENDER, leafSize: 0.26, leaves: 5, leafYears: 2, deciduous: false,
    leaf: '#24521f', autumn: '#24521f', bark: '#4b3b30',
    blossom: '#f3e5ab', fruit: '#f5b041', fruitSize: 0.1, yieldPerLeaf: 0.012, fruitAge: 5, food: 'mangoes',
    myco: 'AM', nfix: false, juglone: false, juglSens: false,
    minT: 2, gdd: 4500, maxWarm: 43, water: 1200, ph: [5.5, 7.5], rootDepth: 3.0, taproot: true,
    blurb: 'Tropical canopy giant producing heavy fruit crops for a century.'
  },
  {
    id: 'hazel', name: 'Hazel', latin: 'Corylus avellana', layer: 'shrub', icon: '🌰',
    internode: 0.28, branchAngle: 34, lambda: 0.32, tropUp: 0.35, latTrop: 0.05, photo: 0.4, maxShoot: 3, shed: 0.18,
    maxH: 6, tipR: 0.0055, density: 600, stems: 5, vigor: 1.0,
    leafType: LEAF.BROAD, leafSize: 0.11, leaves: 4, leafYears: 1, deciduous: true,
    leaf: '#557d31', autumn: '#d9b441', bark: '#7a5a40',
    blossom: null, fruit: '#a0753a', fruitSize: 0.022, yieldPerLeaf: 0.0035, fruitAge: 3, food: 'hazelnuts',
    myco: 'ECM', nfix: false, juglone: false, juglSens: false,
    minT: -30, gdd: 900, maxWarm: 30, water: 600, ph: [5.5, 8.0], rootDepth: 1.2, taproot: false,
    blurb: 'Multi-stemmed nut shrub. Shade tolerant and endlessly coppiceable.'
  },
  {
    id: 'blueberry', name: 'Highbush Blueberry', latin: 'Vaccinium corymbosum', layer: 'shrub', icon: '🫐',
    internode: 0.17, branchAngle: 34, lambda: 0.3, tropUp: 0.3, latTrop: 0.0, photo: 0.4, maxShoot: 3, shed: 0.18,
    maxH: 2, tipR: 0.0045, density: 650, stems: 6, vigor: 1.0,
    leafType: LEAF.BROAD, leafSize: 0.05, leaves: 4, leafYears: 1, deciduous: true,
    leaf: '#4a7a3a', autumn: '#b03a2e', bark: '#8a4b3a',
    blossom: '#ffffff', fruit: '#3b4f9a', fruitSize: 0.014, yieldPerLeaf: 0.003, fruitAge: 2, food: 'blueberries',
    myco: 'ERM', nfix: false, juglone: false, juglSens: true,
    minT: -32, gdd: 800, maxWarm: 30, water: 700, ph: [4.0, 5.6], rootDepth: 0.5, taproot: false,
    blurb: 'Acid-loving berry shrub with ericoid mycorrhizae and crimson autumn colour.'
  },
  {
    id: 'seabuckthorn', name: 'Sea Buckthorn', latin: 'Hippophae rhamnoides', layer: 'shrub', icon: '🟠',
    internode: 0.22, branchAngle: 40, lambda: 0.35, tropUp: 0.28, latTrop: 0.0, photo: 0.4, maxShoot: 3, shed: 0.22,
    maxH: 4, tipR: 0.005, density: 600, stems: 4, vigor: 1.05,
    leafType: LEAF.SLENDER, leafSize: 0.07, leaves: 5, leafYears: 1, deciduous: true,
    leaf: '#8aa08a', autumn: '#a6a36a', bark: '#5a4a3a',
    blossom: null, fruit: '#f28c28', fruitSize: 0.012, yieldPerLeaf: 0.0035, fruitAge: 3, food: 'sea buckthorn berries',
    myco: 'AM', nfix: true, juglone: false, juglSens: false,
    minT: -40, gdd: 700, maxWarm: 32, water: 400, ph: [6.0, 8.5], rootDepth: 1.0, taproot: false,
    blurb: 'Nitrogen-fixing, drought-proof shrub with vitamin-packed berries.'
  },
  {
    id: 'coffee', name: 'Arabica Coffee', latin: 'Coffea arabica', layer: 'shrub', icon: '☕',
    internode: 0.2, branchAngle: 66, lambda: 0.45, tropUp: 0.3, latTrop: -0.04, photo: 0.25, maxShoot: 3, shed: 0.1,
    maxH: 4, tipR: 0.005, density: 650, stems: 1, vigor: 0.95,
    leafType: LEAF.BROAD, leafSize: 0.11, leaves: 5, leafYears: 2, deciduous: false,
    leaf: '#1f4a1a', autumn: '#1f4a1a', bark: '#6a5a48',
    blossom: '#ffffff', fruit: '#b03030', fruitSize: 0.016, yieldPerLeaf: 0.0018, fruitAge: 3, food: 'coffee cherries',
    myco: 'AM', nfix: false, juglone: false, juglSens: false,
    minT: 4, gdd: 3500, maxWarm: 30, water: 1500, ph: [5.0, 6.5], rootDepth: 1.2, taproot: false,
    blurb: 'Shade-loving understory crop. Thrives beneath a protective canopy.'
  }
];

export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map((s, i) => [s.id, { ...s, index: i }]));
SPECIES.forEach((s, i) => (s.index = i));

/**
 * Climate suitability of a species for a site (0..1) with human-readable reasons.
 * site: { minT, gdd, warmest, precip, ph }
 */
export function suitability(sp, site) {
  const reasons = [];
  let score = 1;
  // Cold hardiness: absolute minimum temperature vs species tolerance.
  if (site.minT < sp.minT) {
    const d = sp.minT - site.minT;
    const f = Math.max(0, 1 - d / 8);
    score *= f;
    reasons.push(`winters reach ${site.minT.toFixed(0)}°C (hardy to ${sp.minT}°C)`);
  }
  // Heat units for growth and fruiting.
  const g = site.gdd / sp.gdd;
  if (g < 1) {
    score *= Math.max(0, (g - 0.45) / 0.55);
    reasons.push(`only ${Math.round(site.gdd)} growing degree-days (needs ~${sp.gdd})`);
  }
  // Heat stress.
  if (site.warmest > sp.maxWarm) {
    const f = Math.max(0, 1 - (site.warmest - sp.maxWarm) / 6);
    score *= f;
    reasons.push(`summers too hot (${site.warmest.toFixed(0)}°C mean warmest month)`);
  }
  // Water.
  const w = site.precip / sp.water;
  if (w < 0.8) {
    score *= Math.max(0.15, w / 0.8);
    reasons.push(`dry: ${Math.round(site.precip)} mm/yr rain (prefers ${sp.water})`);
  }
  // Soil pH.
  if (site.ph != null) {
    const [lo, hi] = sp.ph;
    if (site.ph < lo || site.ph > hi) {
      const d = site.ph < lo ? lo - site.ph : site.ph - hi;
      score *= Math.max(0.2, 1 - d / 1.5);
      reasons.push(`soil pH ${site.ph.toFixed(1)} (prefers ${lo}–${hi})`);
    }
  }
  return { score: Math.max(0, Math.min(1, score)), reasons };
}
