// Real-world site model: everything Verdant knows about a patch of land.
// Pulls 10 years of daily ERA5 reanalysis weather (Open-Meteo), SoilGrids 250 m
// soil properties (ISRIC), and GBIF biodiversity occurrences, then derives
// climate normals, Köppen-Geiger class, USDA hardiness zone and leaf phenology.

import { meanGrowingSeasonSun, dayLength } from './sun.js';

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const YEARS = [2016, 2025];

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

async function getJSON(url, ms = 12000) {
  const r = await withTimeout(fetch(url), ms);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export async function geocode(query) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=en&format=json`;
  const j = await getJSON(url, 8000);
  return (j.results || []).map(r => ({
    name: r.name, region: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude, lon: r.longitude, country: r.country_code
  }));
}

export async function reverseName(lat, lon) {
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`;
    const j = await getJSON(url, 6000);
    return { name: j.city || j.locality || 'Your location', region: [j.principalSubdivision, j.countryName].filter(Boolean).join(', ') };
  } catch { return { name: 'Your location', region: `${lat.toFixed(2)}, ${lon.toFixed(2)}` }; }
}

// ---------------------------------------------------------------- climate

async function fetchClimate(lat, lon) {
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
    `&start_date=${YEARS[0]}-01-01&end_date=${YEARS[1]}-12-31` +
    `&daily=temperature_2m_mean,temperature_2m_min,temperature_2m_max,precipitation_sum,shortwave_radiation_sum&timezone=auto`;
  const j = await getJSON(url, 25000);
  const d = j.daily;
  const years = {};
  for (let i = 0; i < d.time.length; i++) {
    const [y, m] = d.time[i].split('-').map(Number);
    const yr = (years[y] ||= { year: y, tMean: Array.from({ length: 12 }, () => []), precip: new Array(12).fill(0), minT: Infinity, maxT: -Infinity, rad: 0, days: 0 });
    const tm = d.temperature_2m_mean[i], tn = d.temperature_2m_min[i], tx = d.temperature_2m_max[i];
    if (tm == null) continue;
    yr.tMean[m - 1].push(tm);
    yr.precip[m - 1] += d.precipitation_sum[i] || 0;
    yr.minT = Math.min(yr.minT, tn);
    yr.maxT = Math.max(yr.maxT, tx);
    yr.rad += d.shortwave_radiation_sum[i] || 0;
    yr.days++;
  }
  const records = Object.values(years).filter(y => y.days > 360).map(y => {
    const monthT = y.tMean.map(a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length));
    let gdd = 0;
    y.tMean.forEach(a => a.forEach(t => (gdd += Math.max(0, t - 5))));
    return {
      year: y.year, monthT, monthP: y.precip, precip: y.precip.reduce((a, b) => a + b, 0),
      gdd, minT: y.minT, maxT: y.maxT, meanT: monthT.reduce((a, b) => a + b, 0) / 12,
      warmest: Math.max(...monthT), coldest: Math.min(...monthT), rad: y.rad
    };
  });
  return { records, elevation: j.elevation, utcOffset: (j.utc_offset_seconds || 0) / 3600, timezone: j.timezone, days: d.time.length };
}

function syntheticClimate(lat) {
  // Fallback used for the landing demo / offline: a temperate oceanic profile.
  const baseT = [5, 6.5, 9, 11.5, 15, 18, 21.5, 21.5, 18.5, 13, 8, 5];
  const baseP = [130, 100, 95, 70, 60, 40, 15, 20, 40, 80, 140, 140];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const records = [];
  for (let y = YEARS[0]; y <= YEARS[1]; y++) {
    const dt = (rnd() - 0.5) * 1.6, pf = 0.75 + rnd() * 0.5;
    const monthT = baseT.map(t => t + dt + (rnd() - 0.5));
    const monthP = baseP.map(p => p * pf * (0.7 + rnd() * 0.6));
    const gdd = monthT.reduce((s, t, i) => s + Math.max(0, t - 5) * MONTH_DAYS[i], 0);
    records.push({ year: y, monthT, monthP, precip: monthP.reduce((a, b) => a + b, 0), gdd,
      minT: -6 - rnd() * 6, maxT: 34 + rnd() * 5, meanT: monthT.reduce((a, b) => a + b, 0) / 12,
      warmest: Math.max(...monthT), coldest: Math.min(...monthT), rad: 4300 });
  }
  return { records, elevation: 60, utcOffset: -8, timezone: 'America/Los_Angeles', days: 3653, synthetic: true };
}

export function normals(records) {
  const n = records.length;
  const monthT = new Array(12).fill(0), monthP = new Array(12).fill(0);
  let gdd = 0, precip = 0, minT = 0, rad = 0;
  for (const r of records) {
    r.monthT.forEach((t, i) => (monthT[i] += t / n));
    r.monthP.forEach((p, i) => (monthP[i] += p / n));
    gdd += r.gdd / n; precip += r.precip / n; minT += r.minT / n; rad += r.rad / n;
  }
  return { monthT, monthP, gdd, precip, minT, rad, meanT: monthT.reduce((a, b) => a + b, 0) / 12,
    warmest: Math.max(...monthT), coldest: Math.min(...monthT) };
}

// Köppen-Geiger classification (Peel, Finlayson & McMahon 2007 rules).
export function koppen(norm, lat) {
  const T = norm.monthT, P = norm.monthP;
  const MAT = norm.meanT, MAP = P.reduce((a, b) => a + b, 0);
  const Thot = Math.max(...T), Tcold = Math.min(...T);
  const summer = lat >= 0 ? [3, 4, 5, 6, 7, 8] : [9, 10, 11, 0, 1, 2];
  const winter = lat >= 0 ? [9, 10, 11, 0, 1, 2] : [3, 4, 5, 6, 7, 8];
  const Ps = summer.map(i => P[i]), Pw = winter.map(i => P[i]);
  const Psum = Ps.reduce((a, b) => a + b, 0), Pwin = Pw.reduce((a, b) => a + b, 0);
  const Pdry = Math.min(...P);
  let Pth = 2 * MAT + 14;
  if (Pwin >= 0.7 * MAP) Pth = 2 * MAT;
  else if (Psum >= 0.7 * MAP) Pth = 2 * MAT + 28;
  const tmon10 = T.filter(t => t >= 10).length;
  let code;
  if (Thot < 10) code = Thot > 0 ? 'ET' : 'EF';
  else if (MAP < 10 * Pth) code = (MAP < 5 * Pth ? 'BW' : 'BS') + (MAT >= 18 ? 'h' : 'k');
  else if (Tcold >= 18) code = Pdry >= 60 ? 'Af' : (Pdry >= 100 - MAP / 25 ? 'Am' : 'Aw');
  else {
    const L = Tcold > 0 ? 'C' : 'D';
    const Psdry = Math.min(...Ps), Pswet = Math.max(...Ps), Pwdry = Math.min(...Pw), Pwwet = Math.max(...Pw);
    let s = 'f';
    if (Psdry < 40 && Psdry < Pwwet / 3) s = 's';
    else if (Pwdry < Pswet / 10) s = 'w';
    let t = 'c';
    if (Thot >= 22) t = 'a';
    else if (tmon10 >= 4) t = 'b';
    else if (L === 'D' && Tcold < -38) t = 'd';
    code = L + s + t;
  }
  return { code, name: KOPPEN_NAMES[code] || 'Mixed climate' };
}

const KOPPEN_NAMES = {
  Af: 'Tropical rainforest', Am: 'Tropical monsoon', Aw: 'Tropical savanna',
  BWh: 'Hot desert', BWk: 'Cold desert', BSh: 'Hot semi-arid', BSk: 'Cold semi-arid',
  Csa: 'Hot-summer Mediterranean', Csb: 'Warm-summer Mediterranean', Csc: 'Cold-summer Mediterranean',
  Cwa: 'Monsoon humid subtropical', Cwb: 'Subtropical highland', Cwc: 'Cold subtropical highland',
  Cfa: 'Humid subtropical', Cfb: 'Temperate oceanic', Cfc: 'Subpolar oceanic',
  Dsa: 'Hot-summer continental (dry summer)', Dsb: 'Warm-summer continental (dry summer)', Dsc: 'Subarctic (dry summer)', Dsd: 'Extreme subarctic',
  Dwa: 'Monsoon hot-summer continental', Dwb: 'Monsoon warm-summer continental', Dwc: 'Monsoon subarctic', Dwd: 'Extreme monsoon subarctic',
  Dfa: 'Hot-summer humid continental', Dfb: 'Warm-summer humid continental', Dfc: 'Subarctic', Dfd: 'Extreme subarctic',
  ET: 'Tundra', EF: 'Ice cap'
};

export function usdaZone(minTc) {
  const F = minTc * 9 / 5 + 32;
  const v = F + 60;
  const n = Math.max(1, Math.min(13, Math.floor(v / 10) + 1));
  const sub = ((v % 10) + 10) % 10 < 5 ? 'a' : 'b';
  return `${n}${sub}`;
}

/** Smooth daily temperature curve from monthly normals (cosine interpolation between month centres). */
export function tempAt(monthT, yearFrac) {
  const m = yearFrac * 12 - 0.5;
  const i0 = Math.floor(m), f = m - i0;
  const a = monthT[(i0 + 12) % 12], b = monthT[(i0 + 13) % 12];
  const s = (1 - Math.cos(f * Math.PI)) / 2;
  return a + (b - a) * s;
}

/** Leaf-out and leaf-fall as fractions of the year, from thermal thresholds. */
export function phenology(monthT) {
  const samples = 365;
  const T = Array.from({ length: samples }, (_, i) => tempAt(monthT, i / samples));
  const min = Math.min(...T), max = Math.max(...T);
  if (min > 11) return { leafOut: 0.08, leafFall: 0.96, evergreenClimate: true };
  if (max < 8) return { leafOut: 0.45, leafFall: 0.62, evergreenClimate: false };
  const upT = 7.5, downT = 9;
  let out = null, fall = null;
  for (let i = 0; i < samples; i++) {
    const a = T[i], b = T[(i + 1) % samples];
    if (out === null && a < upT && b >= upT) out = i / samples;
    if (a >= downT && b < downT) fall = i / samples;
  }
  if (out === null) out = 0.15;
  if (fall === null) fall = (out + 0.6) % 1;
  return { leafOut: out, leafFall: fall, evergreenClimate: false };
}

// ---------------------------------------------------------------- soil

async function fetchSoil(lat, lon) {
  const props = ['clay', 'sand', 'silt', 'soc', 'phh2o', 'nitrogen'];
  const depths = ['0-5cm', '5-15cm', '15-30cm', '30-60cm', '60-100cm'];
  const url = `https://rest.isric.org/soilgrids/v2.0/properties/query?lon=${lon}&lat=${lat}` +
    props.map(p => `&property=${p}`).join('') + depths.map(d => `&depth=${d}`).join('') + '&value=mean';
  const j = await getJSON(url, 10000);
  const out = { layers: depths.map(d => ({ depth: d })) };
  for (const layer of j.properties.layers) {
    const f = layer.unit_measure?.d_factor || 1;
    layer.depths.forEach((d, i) => { out.layers[i][layer.name] = d.values.mean == null ? null : d.values.mean / f; });
  }
  const top = out.layers.slice(0, 3);
  const w = [5, 10, 15];
  const avg = k => {
    let s = 0, ws = 0;
    top.forEach((l, i) => { if (l[k] != null) { s += l[k] * w[i]; ws += w[i]; } });
    return ws ? s / ws : null;
  };
  const soil = { clay: avg('clay'), sand: avg('sand'), silt: avg('silt'), soc: avg('soc'), ph: avg('phh2o'), nitrogen: avg('nitrogen'), layers: out.layers, source: 'SoilGrids 250m (ISRIC)' };
  if (soil.clay == null || soil.ph == null) throw new Error('no soil data here (water / urban mask)');
  return soil;
}

function estimateSoil(norm) {
  // Rough pedotransfer from climate when SoilGrids is unreachable.
  const wet = norm.precip > 900;
  const ph = wet ? 5.6 : norm.precip < 400 ? 7.8 : 6.6;
  const soc = Math.max(4, Math.min(60, 8 + norm.precip / 60 - norm.meanT * 0.4));
  const layers = ['0-5cm', '5-15cm', '15-30cm', '30-60cm', '60-100cm'].map((depth, i) => ({
    depth, clay: 20 + i * 3, sand: 40 - i * 2, silt: 40 - i, soc: soc / (1 + i * 0.9), phh2o: ph + i * 0.1, nitrogen: 2 / (1 + i)
  }));
  return { clay: 22, sand: 40, silt: 38, soc, ph, nitrogen: 1.8, layers, source: 'estimated from climate', estimated: true };
}

export function textureClass(s) {
  const { clay, sand, silt } = s;
  if (clay >= 40) return silt >= 40 ? 'Silty clay' : sand > 45 ? 'Sandy clay' : 'Clay';
  if (clay >= 27) return sand > 45 ? 'Sandy clay loam' : silt > 40 ? 'Silty clay loam' : 'Clay loam';
  if (silt >= 80) return 'Silt';
  if (silt >= 50) return 'Silt loam';
  if (sand >= 85) return 'Sand';
  if (sand >= 70) return 'Loamy sand';
  if (sand > 52) return 'Sandy loam';
  return 'Loam';
}

/** Plant-available water holding capacity (0..1 relative), Saxton-Rawls inspired. */
export function waterHolding(s) {
  const clay = s.clay / 100, sand = s.sand / 100, om = (s.soc || 10) / 1000 * 1.72;
  return Math.max(0.35, Math.min(1.2, 0.6 + clay * 0.9 - sand * 0.45 + om * 6));
}

// ---------------------------------------------------------------- biodiversity

async function fetchGBIF(lat, lon) {
  const d = 0.25;
  const url = `https://api.gbif.org/v1/occurrence/search?kingdomKey=6&hasCoordinate=true&occurrenceStatus=PRESENT` +
    `&decimalLatitude=${(lat - d).toFixed(3)},${(lat + d).toFixed(3)}&decimalLongitude=${(lon - d).toFixed(3)},${(lon + d).toFixed(3)}&limit=300`;
  const j = await getJSON(url, 10000);
  const counts = {};
  for (const o of j.results || []) {
    if (!o.species) continue;
    const c = (counts[o.species] ||= { species: o.species, family: o.family, n: 0 });
    c.n++;
  }
  return { total: j.count, top: Object.values(counts).sort((a, b) => b.n - a.n).slice(0, 8), source: 'GBIF.org' };
}

// ---------------------------------------------------------------- assembly

export function buildSite(base, climate, soil, gbif) {
  const norm = normals(climate.records);
  const k = koppen(norm, base.lat);
  const phen = phenology(norm.monthT);
  const sunMean = meanGrowingSeasonSun(base.lat);
  return {
    ...base, climate, soil, gbif, norm, koppen: k, zone: usdaZone(norm.minT), phen, sunMean,
    texture: textureClass(soil), whc: waterHolding(soil),
    dayLenSummer: dayLength(base.lat, base.lat >= 0 ? 172 : 355),
    dayLenWinter: dayLength(base.lat, base.lat >= 0 ? 355 : 172),
    suitSite: { minT: norm.minT, gdd: norm.gdd, warmest: norm.warmest, precip: norm.precip, ph: soil.ph }
  };
}

export async function loadSite(base, onStep = () => {}) {
  const log = (id, status, detail) => onStep({ id, status, detail });
  log('climate', 'run', 'ERA5 reanalysis via Open-Meteo, 2016–2025 daily');
  log('soil', 'run', 'SoilGrids 250 m, 5 depth horizons');
  log('gbif', 'run', 'GBIF plant occurrences within ~25 km');

  const climateP = fetchClimate(base.lat, base.lon).then(c => { log('climate', 'ok', `${c.days.toLocaleString()} days · ${c.records.length} years · elev ${Math.round(c.elevation)} m`); return c; })
    .catch(e => { log('climate', 'warn', `unavailable (${e.message}), using regional estimate`); return syntheticClimate(base.lat); });
  const gbifP = fetchGBIF(base.lat, base.lon).then(g => { log('gbif', 'ok', `${g.total.toLocaleString()} plant records nearby`); return g; })
    .catch(e => { log('gbif', 'warn', `unavailable (${e.message})`); return null; });
  const soilP = fetchSoil(base.lat, base.lon).then(s => { log('soil', 'ok', `pH ${s.ph.toFixed(1)} · ${textureClass(s)} · SOC ${s.soc.toFixed(0)} g/kg`); return s; })
    .catch(e => e);
  const climate = await climateP;
  let soil = await soilP;
  if (soil instanceof Error) { const e = soil; soil = estimateSoil(normals(climate.records)); log('soil', 'warn', `${e.message}, estimated: pH ${soil.ph.toFixed(1)}`); }
  const gbif = await gbifP;
  log('derive', 'run', 'Köppen-Geiger, USDA zone, phenology, solar ephemeris');
  const site = buildSite(base, climate, soil, gbif);
  log('derive', 'ok', `${site.koppen.code} ${site.koppen.name} · USDA ${site.zone}`);
  return site;
}

export function demoSite() {
  const base = { name: 'Willamette Valley', region: 'Oregon, United States', lat: 45.0, lon: -123.0 };
  const climate = syntheticClimate(base.lat);
  const soil = estimateSoil(normals(climate.records));
  soil.ph = 6.2;
  return buildSite(base, climate, soil, null);
}
