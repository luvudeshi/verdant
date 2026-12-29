// Sun-aware food-forest guild designer.
// Picks species that suit the site's real climate and soil, then lays them
// out in layers: tall canopy on the poleward side (so it never shades the
// rest), sub-canopy fruit trees in the middle, sun-loving shrubs on the
// equatorward edge, with nitrogen fixers interplanted as support species.
import { SPECIES, suitability } from '../data/species.js';
import { mulberry } from './forest.js';

export function rankSpecies(site) {
  return SPECIES.map(sp => ({ sp, ...suitability(sp, site.suitSite) })).sort((a, b) => b.score - a.score);
}

export function designGuild(site, seed = 7) {
  const r = mulberry(seed);
  const ranked = rankSpecies(site).filter(x => x.score > 0.35);
  const pick = (layer, n, pref = () => 0) =>
    ranked.filter(x => x.sp.layer === layer).sort((a, b) => (b.score + pref(b.sp)) - (a.score + pref(a.sp))).slice(0, n).map(x => x.sp);
  const food = sp => (sp.food && !sp.food.includes('wildlife') ? 0.25 : 0);
  let canopy = pick('canopy', 3, sp => food(sp) + (sp.nfix ? 0.2 : 0));
  let sub = pick('subcanopy', 3, food);
  let shrubs = pick('shrub', 3, sp => food(sp) + (sp.nfix ? 0.15 : 0));
  if (!canopy.length) canopy = sub.slice(0, 1);
  if (!sub.length) sub = canopy.slice(0, 1);
  if (!shrubs.length) shrubs = sub.slice(0, 1);
  const pole = site.lat >= 0 ? -1 : 1; // -z is north
  const plants = [];
  const jit = s => (r() - 0.5) * s;
  const row = (list, count, z, spacing) => {
    const width = (count - 1) * spacing;
    for (let i = 0; i < count; i++) {
      const sp = list[i % list.length];
      plants.push({ species: sp.id, x: -width / 2 + i * spacing + jit(1.2), z: z + jit(1.6) });
    }
  };
  row(canopy, 3, pole * 11, 10);
  row(sub, 5, pole * 2.5, 5.2);
  row(shrubs, 7, -pole * 6, 3.1);
  row(shrubs.slice().reverse(), 5, -pole * 9.5, 3.6);
  return { plants, layers: { canopy, sub, shrubs } };
}

export function designMonoculture(site) {
  const ranked = rankSpecies(site).filter(x => x.sp.food && !x.sp.food.includes('wildlife') && x.sp.layer === 'subcanopy');
  const sp = (ranked[0] || rankSpecies(site)[0]).sp;
  const plants = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) plants.push({ species: sp.id, x: -7.5 + i * 5, z: -7.5 + j * 5 });
  return { plants, species: sp };
}
