![Verdant](https://raw.githubusercontent.com/luvudeshi/verdant/main/docs/thumbnail.jpg)

> **Try it live:** [verdant-xi-eight.vercel.app](https://verdant-xi-eight.vercel.app) · **Source:** [github.com/luvudeshi/verdant](https://github.com/luvudeshi/verdant). It runs entirely in the browser, with nothing to install.

## Inspiration

A **food forest** is a layered, perennial garden that works like a woodland edge: nut trees on top, fruit trees below, berry shrubs and nitrogen-fixing plants in between. Compared with a monoculture orchard, it stores more carbon, holds more water and supports more wildlife, and it still feeds people.

The catch is that designing one is a **20-year gamble**. Will this fig survive my winters? Will the walnut poison the apples? Which tree ends up shading which? By the time you find out, the trees are already a decade old.

We wanted a tool that answers those questions **for your actual piece of land**, before you dig a single hole. So we built a digital twin that grows the forest first.

## What it does

### 1. Pick any spot on Earth 🌍

![Globe picker](https://raw.githubusercontent.com/luvudeshi/verdant/main/docs/globe.jpg)

Spin a 3D globe made of **38,821 glowing dots** traced from Natural Earth coastlines. It shows the **live day/night line** for this moment, computed from the subsolar point. Click anywhere on land and a satellite map zooms to street level. Then drag your real **48 × 48 m plot** onto an actual field, park or backyard.

![Satellite map with the plot](https://raw.githubusercontent.com/luvudeshi/verdant/main/docs/globe-map.jpg)

### 2. It builds a model of that exact site 🛰️

For that coordinate, Verdant pulls live open data in parallel:

| Source | What we use |
|---|---|
| **Open-Meteo ERA5** | 10 years of *daily* weather: **3,653 days** of temperature, rain and solar radiation |
| **ISRIC SoilGrids** | Soil profile across **5 depth horizons**: clay, sand, organic carbon, pH |
| **GBIF** | Plant occurrence records near the site |
| **NOAA solar equations** | The exact sun path for every hour of every day |

From that data it works out the **Köppen-Geiger climate class**, the **USDA hardiness zone**, and the real **leaf-out and leaf-fall dates** from the temperature record.

### 3. It designs a guild, then grows it 🌳

Verdant ranks **15 species** against the climate and lays out canopy, sub-canopy and shrub layers. It puts tall trees on the *poleward* side, based on the sun path, so they don't shade the fruit trees.

Then it grows the forest. **Each simulated year replays a real year of that site's weather.** Every tree:
- competes for **light** in a shared 3D shadow grid and for **water** in a soil grid,
- is fed by **nitrogen-fixing** neighbours (alder, sea buckthorn),
- can be poisoned by black walnut **juglone**,
- can be killed by **frost or drought**,
- and is linked to other trees through **mycorrhizal fungal networks** that move carbon from sunlit trees to shaded ones.

![The forest at golden hour](https://raw.githubusercontent.com/luvudeshi/verdant/main/docs/hero.jpg)

A live dashboard tracks **CO₂ stored**, **harvest** (and how many people it could feed), transpiration, canopy cover, leaf area index, **biodiversity** (Shannon \\(H'\\)) and fungal carbon flow. A **Chronicle** logs events as they happen: a drought year, a first harvest, a network forming, a tree shaded out.

### 4. Three ways to look at it 👀

**Canopy**: seasons, blossom, fruit, autumn colour, falling leaves, snow and fireflies, all on that site's real dates.

![Autumn](https://raw.githubusercontent.com/luvudeshi/verdant/main/docs/autumn.jpg)

**Underground**: real soil horizons, every root system, and the glowing fungal network. The pulses are carbon moving between trees.

![Underground network](https://raw.githubusercontent.com/luvudeshi/verdant/main/docs/underground.jpg)

**Light & sun**: the light map the simulation actually uses, plus the real solstice and equinox sun paths for that latitude.

![Light map](https://raw.githubusercontent.com/luvudeshi/verdant/main/docs/lightmap.jpg)

### 5. Test the future 🔥

Shift the real weather record by **+1.5 °C or +3 °C** and watch which species survive. You can also fell a tree and see how its neighbours respond.

## How we built it

### Trees that grow themselves

No tree in Verdant is modelled by hand. Every branch comes from the **self-organizing tree model** of Palubicki et al. (SIGGRAPH 2009).

**Shadow voxels.** The space above the plot is a grid of 0.5 m cells. Each bud casts a pyramid of shadow into the cells below it, fading with depth \\(q\\):

$$ s_{i,j,k} \mathrel{+}= a \cdot b^{-q}, \qquad b = 1.9 $$

We skew that pyramid along the site's **real mean sun vector**, integrated hour by hour from the solar ephemeris. So a tree in Lisbon and a tree in Oslo cast shadows differently.

**Resource allocation (Borchert-Honda).** Light collected by each bud flows down to the root, then back up. At each branch point, the resource \\(v\\) is split between the main axis and the lateral branch by apical dominance \\(\lambda\\):

$$ v_m = v\,\frac{\lambda Q_m}{\lambda Q_m + (1-\lambda)Q_l}, \qquad v_l = v\,\frac{(1-\lambda)Q_l}{\lambda Q_m + (1-\lambda)Q_l} $$

**Shape.** Shoots bend toward light (phototropism) and away from gravity. Branches that don't pay for themselves are shed. Trunk thickness follows the **pipe model**, \\(r^{2.5} = \sum r_i^{2.5}\\). The result: trees look like their species, and they **change shape depending on their neighbours**.

### Ecology on top

- **Water:** real rainfall against soil water-holding capacity (a Saxton-Rawls-style estimate from SoilGrids texture and organic carbon), shared between overlapping root zones.
- **Nitrogen:** fixation by alder and sea buckthorn feeds nearby trees.
- **Allelopathy:** juglone from black walnut suppresses sensitive species.
- **Fungal networks:** ECM, AM and ericoid guilds. Trees in the same guild connect, and carbon flows from sunlit trees to shaded ones. We model this conservatively, because the science is still debated (Karst et al. 2023).
- **Carbon:** computed from wood volume × species wood density. Biodiversity uses Shannon \\(H' = -\sum p_i \ln p_i\\).

### Fast enough to feel instant

The whole simulation runs in a **Web Worker**. One year of a 20-tree forest, covering light, water, nitrogen and fungal carbon for every tree, takes **about 20–60 ms**. Geometry goes to the GPU as **zero-copy transferable buffers**, so the 3D view never stutters.

### Rendering (Three.js / WebGL2 / custom GLSL)

![Landing page](https://raw.githubusercontent.com/luvudeshi/verdant/main/docs/landing.jpg)

- **~300,000 instanced leaves** and **~20,000 branch segments**.
- **Growth, phenology and wind run entirely in vertex shaders.** New shoots extend from their buds. Each leaf buds, changes colour and falls on its own schedule, on the site's real dates. Blossom and fruit appear and ripen. The shadow pass uses the same deformation, so the shadows match.
- **Physically based sky** (Preetham model) and shadowed sunlight that follow the real sun position for the date and hour, with image-based lighting regenerated from that sky.
- **170,000 grass blades** that thin out under the canopy, using the simulation's own light map.
- **Zero image assets.** Bark, leaves, blossom and soil are all painted procedurally in code.
- Post-processing: selective bloom (only the fungal network and fireflies glow), depth of field, and a colour grade.

**Stack:** JavaScript · Three.js · GLSL · Vite · Web Workers · Leaflet · Open-Meteo (ERA5) · ISRIC SoilGrids · GBIF · Natural Earth · Vercel

## Challenges we ran into

- **Tuning a SIGGRAPH model against real ecology.** The apical-dominance term compounds at *every* branch point, so small changes turned oaks into telephone poles. We tuned it by running the simulation headlessly in Node, checking 20-year heights and trunk diameters for each species.
- **Understorey shading.** A pure shadow pyramid fades out a few metres below the leaves, so tall canopies didn't shade the shrubs. We added a long-range attenuation column along the sun direction.
- **Bloom washing out the sky.** HDR bloom made the whole sky glow. We made bloom selective and hid the sky during the underground transition.
- **Slow, patchy public APIs.** Each data source runs in parallel with a timeout and a sensible fallback. For example, where SoilGrids masks out urban land, we estimate the soil from the climate.
- **Clicking on the ocean.** Early versions let you pick the middle of the Pacific. The globe now checks a land mask rasterised from Natural Earth and asks you to pick land.

## Accomplishments that we're proud of

- Trees that look like their species **without being modelled by hand**, and that grow differently depending on who's next to them.
- A year of a whole forest's light, water, nitrogen and fungal carbon, solved **in tens of milliseconds** while rendering at interactive frame rates.
- **Every number on screen comes from real data** for that coordinate.
- It runs in a browser tab on a normal laptop.

## What we learned

- How much of a tree's shape comes down to competition for light.
- How Köppen climate classes and USDA zones are actually calculated.
- That the "wood wide web" is real, but how much carbon it shares is still debated, so we model it cautiously and say so.
- A lot about GPU instancing, custom shaders, and keeping a simulation and a renderer in sync across threads.

## What's next for Verdant

- **Validate** each species against forestry growth-and-yield tables.
- **Terrain:** real elevation and slope, plus microclimates from hillside shading.
- **Planting plan export:** species, coordinates and spacing as a printable PDF you can take outside.
- **More species**, including region-specific natives suggested from the GBIF records.

---

**References:** Palubicki et al. 2009 (*Self-organizing tree models*, SIGGRAPH) · Borchert & Honda 1984 · Shinozaki et al. 1964 (pipe model) · Peel et al. 2007 (Köppen-Geiger) · Preetham et al. 1999 (sky model) · Hersbach et al. 2020 (ERA5) · Poggio et al. 2021 (SoilGrids 2.0) · Simard et al. 1997 · Karst et al. 2023 · Saxton & Rawls 2006
