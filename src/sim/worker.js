// Simulation runs off the main thread so rendering stays at 60 fps while
// a whole forest's light, water and carbon budgets are solved each year.
import { Forest } from './forest.js';

let forest = null;

function transfer(snap) {
  const list = [];
  for (const k of ['branches', 'leaves', 'fruits', 'blossoms', 'roots'])
    for (const a of Object.values(snap[k])) list.push(a.buffer);
  list.push(snap.light.buffer);
  return list;
}

function reply(id, type, extra = {}) {
  const t0 = performance.now();
  const snap = forest.snapshot();
  snap.buildMs = performance.now() - t0;
  Object.assign(snap, extra);
  postMessage({ id, type, snap }, transfer(snap));
}

onmessage = ({ data }) => {
  const { id, type } = data;
  try {
    switch (type) {
      case 'init':
        forest = new Forest(data.site, { seed: data.seed || 1, scenario: data.scenario || 0 });
        for (const p of data.plants || []) forest.plant(p.species, p.x, p.z);
        reply(id, type);
        break;
      case 'plant': {
        const added = [];
        for (const p of data.plants) { const t = forest.plant(p.species, p.x, p.z); if (t) added.push(t.id); }
        reply(id, type, { added });
        break;
      }
      case 'remove':
        forest.remove(data.treeId);
        reply(id, type);
        break;
      case 'clear':
        forest.clear();
        reply(id, type);
        break;
      case 'scenario':
        forest.scenario = data.scenario;
        reply(id, type);
        break;
      case 'step': {
        const t0 = performance.now();
        const years = data.years || 1;
        for (let i = 0; i < years; i++) forest.step();
        const simMs = performance.now() - t0;
        reply(id, type, { simMs, simMsYr: simMs / years });
        break;
      }
    }
  } catch (e) {
    postMessage({ id, type: 'error', error: String(e && e.stack || e) });
  }
};
