import { World } from './world/world.js';
import { SPECIES_BY_ID } from './data/species.js';
import { loadSite, demoSite, geocode, reverseName, tempAt } from './data/site.js';
import { sunPosition, clockToSolar } from './data/sun.js';
import { rankSpecies, designGuild, designMonoculture } from './sim/design.js';
import { sparkline } from './ui/charts.js';
import { Globe } from './ui/globe.js';
import { MapPicker } from './ui/mapPicker.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fmt = (v, d = 0) => v.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });

const world = new World($('#gl'));

// ------------------------------------------------------------------ simulation worker RPC
const worker = new Worker(new URL('./sim/worker.js', import.meta.url), { type: 'module' });
let msgId = 0;
const waiting = new Map();
worker.onmessage = ({ data }) => {
  const w = waiting.get(data.id);
  waiting.delete(data.id);
  if (data.type === 'error') { console.error(data.error); w?.reject(new Error(data.error)); }
  else w?.resolve(data.snap);
};
const call = (type, payload = {}) => new Promise((resolve, reject) => {
  const id = ++msgId;
  waiting.set(id, { resolve, reject });
  worker.postMessage({ id, type, ...payload });
});

const S = {
  site: null, t: 0, playing: false, speed: 0.16, hour: 16, under: 0, overlay: 0, view: 'canopy',
  tool: 'plant', species: 'apple', shown: null, pending: null, stepping: null, selected: null, wind: 1, simMs: 0
};

// ------------------------------------------------------------------ snapshots & time
function show(snap) {
  S.shown = snap;
  if (snap.simMsYr) S.simMs = snap.simMsYr;
  world.setSnapshot(snap);
  renderDash(snap);
  renderEvents(snap);
  renderInspector();
}

function receive(snap) {
  if (!S.shown || snap.year <= S.shown.year || snap.year <= Math.floor(S.t)) { S.pending = null; show(snap); }
  else S.pending = snap;
}

function requestStep() {
  S.stepping = call('step').then(snap => { S.stepping = null; receive(snap); }).catch(() => { S.stepping = null; });
}

function tick(dt) {
  if (!S.shown) return;
  if (S.playing) {
    let nt = S.t + dt * S.speed;
    const next = S.shown.year + 1;
    if (nt >= next) {
      if (S.pending && S.pending.year === next) { show(S.pending); S.pending = null; }
      else nt = next - 1e-4;
    }
    S.t = nt;
    if (!S.pending && !S.stepping && S.t - S.shown.year > 0.5) requestStep();
  }
}

async function fastForward(years = 10) {
  const btn = $('#ff');
  btn.disabled = true;
  const wasPlaying = S.playing;
  setPlaying(false);
  if (S.stepping) await S.stepping;
  let n = years;
  if (S.pending) n -= 1;
  const snap = await call('step', { years: n });
  S.pending = null;
  show(snap);
  S.t = snap.year + ((S.site.phen.leafOut + 0.32) % 1);
  btn.disabled = false;
  toast(`Simulated ${years} years in ${fmt(snap.simMs || 0)} ms: light, water, nitrogen and fungal carbon solved for every tree, every year`);
  if (wasPlaying) setPlaying(true);
}

function setPlaying(p) {
  S.playing = p;
  $('#play span').textContent = p ? '❚❚' : '▶';
}

// ------------------------------------------------------------------ site setup
async function useSite(site, { plants, preGrow = 0, playing = false, fly = true, demo = false } = {}) {
  S.site = site; S.demo = demo;
  world.setSite(site);
  if (!demo) history.replaceState(null, '', `#${site.lat.toFixed(4)},${site.lon.toFixed(4)}`);
  const design = plants ? { plants } : designGuild(site);
  S.pending = null;
  let snap = await call('init', { site, plants: design.plants, seed: 11, scenario: S.scenario || 0 });
  if (preGrow) snap = await call('step', { years: preGrow });
  S.lastYear = undefined;
  show(snap);
  S.t = snap.year + (preGrow ? (site.phen.leafOut + 0.33) % 1 : Math.max(0, site.phen.leafOut - 0.06));
  renderSite();
  renderPalette();
  if (fly) world.flyTo([30, 15, 34], [0, 3, 0], 2.6);
  setPlaying(playing);
}

const QUICK = [
  ['Kyoto', 'Japan', 35.0116, 135.7681], ['Nairobi', 'Kenya', -1.2864, 36.8172], ['Lisbon', 'Portugal', 38.7223, -9.1393],
  ['Vancouver', 'Canada', 49.2827, -123.1207], ['Oaxaca', 'Mexico', 17.0732, -96.7266], ['São Paulo', 'Brazil', -23.5505, -46.6333],
  ['Delhi', 'India', 28.6139, 77.209], ['Melbourne', 'Australia', -37.8136, 144.9631], ['Minneapolis', 'USA', 44.9778, -93.265], ['Bristol', 'UK', 51.4545, -2.5879]
];

const STEP_LABELS = { climate: 'Climate', soil: 'Soil profile', gbif: 'Biodiversity', derive: 'Site model' };
async function loadLocation(base) {
  world.cinematic = false;
  $('#results').innerHTML = '';
  const ld = $('#loading');
  ld.classList.remove('hidden', 'fade');
  $('#loadTitle').textContent = `Building a digital twin of ${base.name}`;
  const ul = $('#steps');
  ul.innerHTML = '';
  const items = {};
  const site = await loadSite(base, ({ id, status, detail }) => {
    let li = items[id];
    if (!li) { li = items[id] = document.createElement('li'); ul.appendChild(li); }
    li.className = status;
    li.innerHTML = `<span class="st">${status === 'ok' ? '✓' : status === 'warn' ? '!' : '●'}</span><span class="lab">${STEP_LABELS[id]}</span><span class="det">${detail || ''}</span>`;
  });
  const li = document.createElement('li');
  li.className = 'run';
  li.innerHTML = `<span class="st">●</span><span class="lab">Guild design</span><span class="det">ranking ${Object.keys(SPECIES_BY_ID).length} species against this climate</span>`;
  ul.appendChild(li);
  await useSite(site, { playing: false });
  li.className = 'ok'; li.querySelector('.st').textContent = '✓';
  li.querySelector('.det').textContent = `${S.shown.trees.length} plants laid out by sun path and canopy layer`;
  setTimeout(() => { ld.classList.add('fade'); setTimeout(() => ld.classList.add('hidden'), 800); }, 900);
  setLanding(false);
  toast(`Designed a ${S.shown.trees.length}-plant guild for a ${site.koppen.name.toLowerCase()} climate. Press ▶ to watch it grow.`, 6000);
}

// ------------------------------------------------------------------ rendering UI
function renderSite() {
  const s = S.site;
  $('#siteName').textContent = `${s.name}${s.region ? ', ' + s.region.split(',').pop().trim() : ''}`;
  const lat = `${Math.abs(s.lat).toFixed(2)}°${s.lat >= 0 ? 'N' : 'S'}`, lon = `${Math.abs(s.lon).toFixed(2)}°${s.lon >= 0 ? 'E' : 'W'}`;
  $('#siteMeta').textContent = `${lat} ${lon} · ${s.koppen.code} ${s.koppen.name} · USDA ${s.zone} · pH ${s.soil.ph.toFixed(1)} ${s.texture.toLowerCase()}`;
  // season bar
  const { leafOut, leafFall } = s.phen;
  const el = $('#seasonLeaf');
  if (leafFall > leafOut) { el.style.left = leafOut * 100 + '%'; el.style.width = (leafFall - leafOut) * 100 + '%'; el.style.background = ''; }
  else {
    el.style.left = '0'; el.style.width = '100%';
    const a = (leafFall * 100).toFixed(1), b = (leafOut * 100).toFixed(1);
    el.style.background = `linear-gradient(90deg, rgba(120,200,90,.3) 0%, rgba(230,150,60,.36) ${a}%, transparent ${a}%, transparent ${b}%, rgba(150,220,110,.32) ${b}%, rgba(120,200,90,.3) 100%)`;
  }
  $('#months').innerHTML = MONTHS.map(m => `<span>${m}</span>`).join('');
}

function renderPalette() {
  const ranked = rankSpecies(S.site);
  const el = $('#species');
  el.innerHTML = '';
  for (const { sp, score, reasons } of ranked) {
    const d = document.createElement('div');
    d.className = 'sp' + (sp.id === S.species ? ' on' : '') + (score < 0.3 ? ' bad' : '');
    const pc = Math.round(score * 100);
    const col = score > 0.7 ? '#c4ec6c' : score > 0.4 ? '#ffc56a' : '#ff7a6b';
    const tags = [sp.layer === 'subcanopy' ? 'sub-canopy' : sp.layer, sp.myco === 'BOTH' ? 'ECM+AM' : sp.myco];
    d.innerHTML = `<div class="sw" style="background:${sp.leaf}">${sp.icon}</div>
      <div><div class="nm">${sp.name}</div><div class="lt">${sp.latin}</div>
      <div class="tags">${tags.map(t => `<span class="tag">${t}</span>`).join('')}${sp.nfix ? '<span class="tag n">N-fixer</span>' : ''}${sp.juglone ? '<span class="tag j">juglone</span>' : ''}</div></div>
      <div class="suit">${pc}%<div class="bar"><i style="width:${pc}%;background:${col}"></i></div></div>`;
    d.title = `${sp.blurb}\n\n${reasons.length ? 'Limits here: ' + reasons.join('; ') : 'Well suited to this site.'}`;
    d.onclick = () => { S.species = sp.id; setTool('plant'); renderPalette(); };
    el.appendChild(d);
  }
}

const KPI = [
  { id: 'co2', label: 'CO₂ stored', icon: '◍', wide: true, val: h => h.co2 / 1000, unit: 't', d: 2, delta: (h, p) => p ? `+${fmt((h.co2 - p.co2) / 1000, 2)} t this year · ≈ ${fmt(h.co2 / 0.17)} km of driving offset` : '', color: '#c4ec6c' },
  { id: 'food', label: 'Harvest', icon: '◒', val: h => h.food, unit: 'kg/yr', d: 0, delta: h => h.food > 0 ? `feeds ≈ ${fmt(h.food / 146, 1)} people's fruit` : 'not yet bearing', color: '#ffc56a' },
  { id: 'canopy', label: 'Canopy cover', icon: '◐', val: h => h.canopy * 100, unit: '%', d: 0, delta: h => `leaf area index ${fmt(h.lai, 2)}`, color: '#7fdc9c' },
  { id: 'water', label: 'Transpiration', icon: '◌', val: h => h.water, unit: 'm³/yr', d: 0, delta: h => `${fmt(h.precip)} mm rain (${h.wxYear})`, color: '#6fc3ff' },
  { id: 'bio', label: 'Diversity', icon: '✿', val: h => h.shannon, unit: "H′", d: 2, delta: h => `${h.species} species · ${h.layers} layers`, color: '#e59cff' },
  { id: 'net', label: 'Fungal network carbon', icon: '⌬', wide: true, val: h => h.network, unit: 'kg C/yr', d: 1, delta: h => `${h.links} root-to-root mycorrhizal links`, color: '#58f5d0' }
];
function renderDash(snap) {
  const H = snap.history;
  const h = H[H.length - 1], p = H[H.length - 2];
  const el = $('#kpis');
  if (!el.children.length) {
    el.innerHTML = KPI.map(k => `<div class="kpi${k.wide ? ' wide' : ''}" id="k-${k.id}"><div class="k"><span style="color:${k.color}">${k.icon}</span>${k.label}</div><div class="v">–</div><div class="d"></div><canvas></canvas></div>`).join('');
  }
  for (const k of KPI) {
    const c = $(`#k-${k.id}`);
    if (!h) { c.querySelector('.v').innerHTML = `0<small>${k.unit}</small>`; c.querySelector('.d').textContent = ''; sparkline(c.querySelector('canvas'), []); continue; }
    c.querySelector('.v').innerHTML = `${fmt(k.val(h), k.d)}<small>${k.unit}</small>`;
    c.querySelector('.d').textContent = k.delta(h, p);
    c.querySelector('.d').style.color = k.color;
    sparkline(c.querySelector('canvas'), H.map(k.val), k.color);
  }
  const live = snap.trees.filter(t => !t.dead).length;
  $('#treeCount').textContent = `${live} living plants`;
}

const EV_ICON = { drought: '🌵', wet: '🌧️', frost: '❄️', death: '🥀', harvest: '🧺', network: '🍄', juglone: '⚗️', nitrogen: '🫘', cut: '🪓' };
let lastEvKey = '';
function renderEvents(snap) {
  const ev = snap.events.slice().reverse();
  const key = ev.length + ':' + (ev[0]?.text || '');
  if (key === lastEvKey) return;
  lastEvKey = key;
  $('#events').innerHTML = ev.length ? ev.map(e => `<div class="ev"><span class="ic">${EV_ICON[e.type] || '•'}</span><span><span class="yr">Y${e.year}</span>${e.text}</span></div>`).join('')
    : `<div class="muted small" style="padding:8px 4px;line-height:1.5">Nothing has happened yet. Press play: droughts, frosts, first harvests, fungal networks and competition will be logged here as they emerge from the simulation.</div>`;
}

function meter(label, v, color, txt) {
  const pc = Math.max(0, Math.min(1, v)) * 100;
  return `<div class="meter"><span>${label}</span><span class="tr"><i style="width:${pc}%;background:${color}"></i></span><span class="val">${txt ?? Math.round(pc) + '%'}</span></div>`;
}
function renderInspector() {
  const el = $('#inspector');
  const t = S.selected && S.shown?.trees.find(x => x.id === S.selected);
  if (!t) { el.classList.add('hidden'); return; }
  const sp = SPECIES_BY_ID[t.species];
  el.classList.remove('hidden');
  const flow = t.netFlow;
  const flowTxt = Math.abs(flow) < 0.01 ? 'not linked yet' : flow > 0 ? `receiving ${fmt(flow, 2)} kg C/yr from neighbours` : `donating ${fmt(-flow, 2)} kg C/yr to shaded neighbours`;
  el.innerHTML = `<button class="close">✕</button>
    <h4>${sp.name} <span class="muted" style="font-size:16px">#${t.id}</span></h4>
    <div class="lt">${sp.latin} · ${t.dead ? `<span style="color:var(--danger)">${t.cause}</span>` : `age ${t.age} yr`}</div>
    <div class="grid">
      <div>${fmt(t.height, 1)}<small>height m</small></div>
      <div>${fmt(t.dbh, 0)}<small>DBH cm</small></div>
      <div>${fmt(t.co2, 0)}<small>CO₂ kg</small></div>
      <div>${fmt(t.canopyR * 2, 1)}<small>crown m</small></div>
      <div>${fmt(t.yield, 1)}<small>${sp.food ? 'kg/yr' : 'no crop'}</small></div>
      <div>${fmt(t.nodes)}<small>shoots</small></div>
    </div>
    ${meter('Light', Math.min(1, t.light), '#ffd166')}
    ${meter('Water', (t.water - 0.25) / 0.75, '#6fc3ff')}
    ${meter('Nitrogen', (t.nitro - 0.72) / 0.28, '#9ff1d9')}
    ${meter('Climate fit', t.climate, '#c4ec6c')}
    ${t.jugl > 0.05 ? meter('Juglone', t.jugl, '#ff7a6b') : ''}
    <div class="note">⌬ ${sp.myco === 'BOTH' ? 'ECM + AM' : sp.myco} network: ${flowTxt}.<br>${sp.blurb}</div>`;
  el.querySelector('.close').onclick = () => { S.selected = null; renderInspector(); };
}

let toastTimer;
function toast(msg, ms = 3800) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

function setTool(t) {
  S.tool = t;
  $$('#tools button').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
}

function setView(v) {
  S.view = v;
  $$('#views button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  S.under = v === 'under' ? 1 : 0;
  S.overlay = v === 'light' ? 1 : 0;
  world.setView(v === 'under' ? 'under' : 'canopy');
  if (v === 'under') toast('Underground: roots and the common mycorrhizal network. Pulses show carbon moving from sunlit trees to shaded ones.', 5000);
  if (v === 'light') toast('Light map from the simulation\'s shadow grid, plus the real sun paths for the solstices and equinox at this latitude.', 5000);
}

function setCinematic(on) {
  world.cinematic = on;
  document.body.classList.toggle('cine', on);
}

// ------------------------------------------------------------------ interaction
const canvas = $('#gl');
let down = null;
const matureR = sp => sp.layer === 'canopy' ? sp.maxH * 0.28 : sp.layer === 'subcanopy' ? sp.maxH * 0.38 : sp.maxH * 0.45;
function nearestTree(p) {
  if (!S.shown || !p) return null;
  let best = null, bd = 1e9;
  for (const t of S.shown.trees) {
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    const lim = Math.max(0.9, Math.min(3, t.canopyR * 0.5));
    if (d < lim && d < bd) { bd = d; best = t; }
  }
  return best;
}
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointermove', e => {
  if (!S.site || S.view === 'under') return;
  const p = world.groundPoint(e.clientX, e.clientY);
  const hint = $('#hint');
  if (!p) { hint.classList.remove('show'); return; }
  const inPlot = Math.abs(p.x) < 23 && Math.abs(p.z) < 23;
  if (S.tool === 'plant') {
    const sp = SPECIES_BY_ID[S.species];
    world.forestHover = { x: p.x, z: p.z, r: inPlot ? matureR(sp) : -1 };
    const suit = rankSpecies(S.site).find(r => r.sp.id === sp.id).score;
    hint.textContent = inPlot ? `Click to plant ${sp.name} · ${Math.round(suit * 100)}% suited · ring = mature crown` : 'Outside the plot';
    hint.classList.add('show');
  } else {
    const t = nearestTree(p);
    world.forestHover = t ? { x: t.x, z: t.z, r: Math.max(0.8, t.canopyR * 0.6) } : { x: 0, z: 0, r: -1 };
    if (t) {
      const sp = SPECIES_BY_ID[t.species];
      hint.textContent = S.tool === 'fell' ? `Click to fell ${sp.name} #${t.id}` : `${sp.name} #${t.id} · ${fmt(t.height, 1)} m · click to inspect`;
      hint.classList.add('show');
    } else hint.classList.remove('show');
  }
});
canvas.addEventListener('pointerleave', () => { world.forestHover = { x: 0, z: 0, r: -1 }; $('#hint').classList.remove('show'); });
canvas.addEventListener('pointerup', async e => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5 || !S.site || S.view === 'under') return;
  const p = world.groundPoint(e.clientX, e.clientY);
  if (!p) return;
  if (S.tool === 'plant') {
    const snap = await call('plant', { plants: [{ species: S.species, x: p.x, z: p.z }] });
    if (!snap.added?.length) toast('Can\'t plant there: outside the plot or too close to another plant.');
    receive(snap);
  } else {
    const t = nearestTree(p);
    if (!t) { S.selected = null; renderInspector(); return; }
    if (S.tool === 'fell') {
      receive(await call('remove', { treeId: t.id }));
      if (S.selected === t.id) S.selected = null;
      toast(`Felled ${SPECIES_BY_ID[t.species].name} #${t.id}. Its fungal links are gone, and its neighbours lose their subsidy next year.`);
    } else { S.selected = t.id; renderInspector(); }
  }
});

$$('#tools button').forEach(b => (b.onclick = () => setTool(b.dataset.tool)));
$$('#views button').forEach(b => (b.onclick = () => setView(b.dataset.view)));
$$('#speed button').forEach(b => (b.onclick = () => { S.speed = +b.dataset.speed; $$('#speed button').forEach(x => x.classList.toggle('on', x === b)); }));
$('#play').onclick = () => setPlaying(!S.playing);
$('#ff').onclick = () => fastForward(10);
$('#cine').onclick = () => setCinematic(!world.cinematic);
$('#hour').oninput = e => { S.hour = +e.target.value; };
$('#scenario').onchange = async e => {
  S.scenario = +e.target.value;
  receive(await call('scenario', { scenario: S.scenario }));
  toast(S.scenario ? `Climate scenario: the real 2016–2025 weather record shifted +${S.scenario} °C with drier summers. Watch which species cope.` : 'Back to the observed climate record.');
  renderPalette();
};
$('#autoGuild').onclick = async () => {
  const d = designGuild(S.site, Math.floor(Math.random() * 1e6));
  await call('clear');
  receive(await call('plant', { plants: d.plants }));
  S.t = Math.max(0, S.site.phen.leafOut - 0.06);
  S.lastYear = undefined;
  const names = [...d.layers.canopy, ...d.layers.sub, ...d.layers.shrubs].map(s => s.name);
  toast(`Guild: ${[...new Set(names)].join(', ')}. Canopy trees go on the ${S.site.lat >= 0 ? 'north' : 'south'} side so they never shade the fruit trees.`, 6500);
};
$('#mono').onclick = async () => {
  const d = designMonoculture(S.site);
  await call('clear');
  receive(await call('plant', { plants: d.plants }));
  S.t = Math.max(0, S.site.phen.leafOut - 0.06);
  toast(`Monoculture: 16 × ${d.species.name}. Compare its carbon, diversity and network with a guild.`);
};
$('#clear').onclick = async () => { await call('clear'); receive(await call('plant', { plants: [] })); S.t = Math.max(0, S.site.phen.leafOut - 0.06); S.selected = null; renderInspector(); };
$('#siteChip').onclick = () => { setLanding(true); $('#q').focus(); };

window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (S.picker && e.key !== 'Escape') return;
  if (e.code === 'Space') { e.preventDefault(); setPlaying(!S.playing); }
  else if (e.key === 'c' || e.key === 'C') setCinematic(!world.cinematic);
  else if (e.key === 'Escape' && S.picker) closePicker();
  else if (e.key === 'Escape') { setCinematic(false); S.selected = null; renderInspector(); }
  else if (e.key === 'u') setView(S.view === 'under' ? 'canopy' : 'under');
  else if (e.key === 'l') setView(S.view === 'light' ? 'canopy' : 'light');
  else if (e.key === 'f') fastForward(10);
});

// ------------------------------------------------------------------ landing
$('#quick').innerHTML = QUICK.map(([n, c], i) => `<button data-i="${i}">${n}<span>${c}</span></button>`).join('');
$$('#quick button').forEach(b => (b.onclick = () => { const [name, country, lat, lon] = QUICK[+b.dataset.i]; loadLocation({ name, region: country, lat, lon }); }));
let qTimer, results = [];
$('#q').addEventListener('input', e => {
  clearTimeout(qTimer);
  const q = e.target.value.trim();
  if (q.length < 2) { $('#results').innerHTML = ''; return; }
  qTimer = setTimeout(async () => {
    try { results = await geocode(q); } catch { results = []; }
    $('#results').innerHTML = results.map((r, i) => `<div data-i="${i}">${r.name}<small>${r.region}</small></div>`).join('');
    $$('#results div').forEach(d => (d.onclick = () => loadLocation(results[+d.dataset.i])));
  }, 280);
});
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter' && results[0]) loadLocation(results[0]); });
$('#geo').onclick = () => {
  if (!navigator.geolocation) return toast('Geolocation is not available in this browser.');
  navigator.geolocation.getCurrentPosition(async pos => {
    const { latitude: lat, longitude: lon } = pos.coords;
    const nm = await reverseName(lat, lon);
    loadLocation({ ...nm, lat, lon });
  }, () => toast('Location permission was denied.'));
};
$('#explore').onclick = () => setLanding(false);

// ------------------------------------------------------------------ globe → map → grow
let globe = null, mapPick = null, pkSel = null, pkTimer = 0, pkReq = 0;
const fmtLL = (lat, lon) => `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(3)}°${lon >= 0 ? 'E' : 'W'}`;
function openPicker() {
  const P = $('#picker');
  P.classList.remove('hidden');
  requestAnimationFrame(() => P.classList.add('on'));
  S.picker = true;
  if (!globe) {
    globe = new Globe($('#globeWrap'), { pins: QUICK.map(([name, region, lat, lon]) => ({ name, region, lat, lon })), onPick: pickPoint });
    window.verdant.globe = globe;
    globe.onOcean = () => {
      const h = $('.pk-head p');
      h.textContent = 'That’s open ocean. Food forests need land: try a coastline or a continent.';
      h.classList.add('warn');
      clearTimeout(h._t);
      h._t = setTimeout(() => { h.textContent = 'Drag to spin · scroll to zoom · click anywhere on Earth, or a pin'; h.classList.remove('warn'); }, 3200);
    };
    globe.onHover = (h, e) => {
      const el = $('#pkHover');
      if (!h) return el.classList.remove('on');
      el.innerHTML = h.pin ? `<b>${h.name}</b>${h.region}` : fmtLL(h.lat, h.lon);
      el.style.left = e.clientX + 'px'; el.style.top = e.clientY + 'px';
      el.classList.add('on');
    };
  }
  globe.resize();
  globe.start();
  const d = new Date();
  $('#pkTime').textContent = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
function closePicker() {
  const P = $('#picker');
  P.classList.remove('on');
  S.picker = false;
  setTimeout(() => { if (!S.picker) { P.classList.add('hidden'); globe?.stop(); } }, 600);
}
function pickPoint(p) {
  const P = $('#picker');
  const wasOpen = P.classList.contains('mapopen');
  P.classList.add('mapopen');
  if (innerWidth > 900) globe.offTarget = Math.min(560, innerWidth * 0.46) / 2 + 12;
  if (!mapPick) {
    mapPick = new MapPicker($('#pkMap'), { onMove: c => placeName(c) });
    $$('#pkLayers button').forEach(b => (b.onclick = () => {
      $$('#pkLayers button').forEach(x => x.classList.toggle('on', x === b));
      mapPick.setMode(b.dataset.l);
    }));
  }
  if (p.name) pkSel = { name: p.name, region: p.region, lat: p.lat, lon: p.lon, fixed: true };
  $('#pkName').textContent = p.name || 'Locating…';
  $('#pkCoords').textContent = fmtLL(p.lat, p.lon);
  setTimeout(() => { mapPick.invalidate(); mapPick.flyTo(p.lat, p.lon, 16); }, wasOpen ? 0 : 450);
}
function placeName(c) {
  $('#pkCoords').textContent = fmtLL(c.lat, c.lon);
  if (pkSel?.fixed && Math.hypot(pkSel.lat - c.lat, pkSel.lon - c.lon) < 0.02) { pkSel = { ...pkSel, lat: c.lat, lon: c.lon }; return; }
  pkSel = { name: 'Your plot', region: '', lat: c.lat, lon: c.lon };
  clearTimeout(pkTimer);
  const id = ++pkReq;
  pkTimer = setTimeout(async () => {
    const nm = await reverseName(c.lat, c.lon);
    if (id !== pkReq) return;
    pkSel = { ...pkSel, ...nm };
    $('#pkName').textContent = nm.name + (nm.region ? ', ' + nm.region.split(', ').pop() : '');
  }, 450);
}
$('#openGlobe').onclick = openPicker;
$('#pkClose').onclick = closePicker;
$('#pkGrow').onclick = async () => {
  const c = mapPick.center();
  let sel = { ...(pkSel || {}), lat: c.lat, lon: c.lon };
  if (!sel.name || sel.name === 'Your plot') {
    $('#pkGrow').textContent = 'Locating…';
    clearTimeout(pkTimer); pkReq++;
    sel = { ...sel, ...(await reverseName(c.lat, c.lon)) };
    $('#pkGrow').textContent = 'Grow a forest here →';
  }
  closePicker();
  loadLocation({ name: sel.name || 'Your plot', region: sel.region || '', lat: sel.lat, lon: sel.lon });
};
function setLanding(on) {
  $('#landing').classList.toggle('gone', !on); document.body.classList.toggle('landing', on);
  world.frameShiftTarget = on && innerWidth > 900 ? 1 : 0;
  world.landingCam = on && S.demo;
  if (!on && S.landingHour) { S.hour = S.landingHour; S.landingHour = 0; $('#hour').value = S.hour; }
  if (!on && S.demo && S.speed < 0.07) S.speed = 0.07;
}
// the landing page always shows the forest at golden hour, whatever the season
const goldenCache = new Map();
function goldenHour(site, t) {
  const doy = Math.floor((((t % 1) + 1) % 1) * 365) + 1;
  const key = site.lat + ':' + doy;
  if (goldenCache.has(key)) return goldenCache.get(key);
  let best = 18, bd = 1e9;
  for (let h = 13; h <= 22; h += 0.05) {
    const e = sunPosition(site.lat, doy, clockToSolar(site.lon, site.climate.utcOffset || 0, doy, h)).elevation;
    const d = Math.abs(e - 19);
    if (d < bd) { bd = d; best = h; }
  }
  goldenCache.set(key, best);
  return best;
}
function landingLive() {
  const snap = S.shown; if (!snap) return;
  const h = snap.history[snap.history.length - 1] || {};
  const live = snap.trees.filter(t => !t.dead).length;
  const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  set('#llYear', String(snap.year));
  set('#llTrees', String(live));
  set('#llLeaves', fmt(snap.leaves.mat.length / 16 / 1000, 0) + 'k');
  set('#llCo2', fmt((h.co2 || 0) / 1000, 1));
  set('#llFood', fmt(h.food || 0, 0));
  set('#llNet', String(h.links || 0));
  const ev = snap.events[snap.events.length - 1];
  set('#llSeason', ev ? '“' + ev.text.replace(/<[^>]+>/g, '') + '”' : '');
}
setLanding(true);

// ------------------------------------------------------------------ HUD
let hudT = 0, frames = 0, fps = 60;
function hud(dt) {
  hudT += dt; frames++;
  if (hudT < 0.25) return;
  fps = frames / hudT; hudT = 0; frames = 0;
  if (!S.shown) return;
  const frac = ((S.t % 1) + 1) % 1;
  $('#yearLabel').textContent = `Year ${S.shown.year}`;
  const m = Math.floor(frac * 12);
  const since = ((frac - S.site.phen.leafOut) % 1 + 1) % 1, season = ((S.site.phen.leafFall - S.site.phen.leafOut) % 1 + 1) % 1;
  const phase = since < 0.06 ? 'bud break' : since < season - 0.1 ? 'in leaf' : since < season + 0.03 ? 'autumn colour' : 'dormant';
  $('#monthLabel').textContent = `${MONTHS_LONG[m]} · ${phase}`;
  $('#seasonNow').style.left = `calc(${(frac * 100).toFixed(2)}% - 1px)`;
  const h = Math.floor(S.hour), mm = Math.floor((S.hour - h) * 60);
  $('#hourLabel').textContent = `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const wx = S.shown.wx;
  const T = world.tempNow ?? 0;
  const sun = world.sunInfo;
  $('#weather').innerHTML = `<span>🌡 <b>${fmt(T, 1)}°C</b></span><span>☀ sun <b>${fmt(sun?.elevation ?? 0, 0)}°</b> elev · <b>${fmt(sun?.azimuth ?? 0, 0)}°</b> az</span>` +
    (wx ? `<span>🌧 <b>${fmt(wx.precip)}</b> mm · weather of <b>${wx.source}</b>${S.scenario ? ` +${S.scenario}°C` : ''}</span>` : `<span class="muted">year 0 · press play</span>`);
  const L = S.shown.leaves.mat.length / 16, B = S.shown.branches.mat.length / 16;
  $('#perf').textContent = `${fmt(fps)} fps · ${fmt(L)} leaves · ${fmt(B)} branch segments · ${fmt(S.shown.trees.reduce((s, t) => s + (t.nodes || 0), 0))} shoots${S.simMs ? ` · sim ${fmt(S.simMs, 0)} ms/yr` : ''}`;
}

// ------------------------------------------------------------------ main loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  tick(dt);
  if (S.site && document.body.classList.contains('landing') && S.demo) {
    if (!S.landingHour) S.landingHour = S.hour;
    S.hour += (goldenHour(S.site, S.t) - S.hour) * Math.min(1, dt * 1.5);
    if ((S.llT = (S.llT || 0) + dt) > 0.5) { S.llT = 0; landingLive(); }
  }
  if (S.site && !S.picker) {
    world.update(dt, { t: S.t, hour: S.hour, under: S.under, overlay: S.overlay, wind: S.wind, playing: S.playing, speed: S.speed / 0.16, wx: S.shown?.wx });
  }
  hud(dt);
  requestAnimationFrame(frame);
}

// boot: demo forest grown in the background behind the landing page
(async () => {
  const hash = location.hash.slice(1).split(',').map(Number);
  await useSite(demoSite(), { preGrow: 14, playing: true, fly: false, demo: true });
  S.t = Math.floor(S.t) + 0.36; // open in early summer, not mid-winter
  S.speed = 0.012; // a slow summer drift behind the landing copy
  $$('#speed button').forEach(x => x.classList.toggle('on', x.dataset.speed === '0.07'));
  world.camera.position.set(30, 10, 34);
  world.controls.target.set(0, 4.2, 0);
  world.cinematic = true;
  world.landingCam = document.body.classList.contains('landing');
  // let the camera settle into the hero shot before lifting the veil
  setTimeout(() => $('#veil').classList.add('up'), 700);
  $('#explore').addEventListener('click', () => { world.cinematic = false; world.flyTo([30, 12, 33], [0, 4.5, 0], 2.8); });
  if (hash.length === 2 && hash.every(Number.isFinite)) {
    const nm = await reverseName(hash[0], hash[1]);
    loadLocation({ ...nm, lat: hash[0], lon: hash[1] });
  }
})();
requestAnimationFrame(frame);

// expose for debugging
window.verdant = { S, world, call };
