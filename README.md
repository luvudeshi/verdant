# Verdant

**A real-world digital twin for food forests.** Pick any patch of land on Earth. Verdant pulls its real climate, soil, sunlight and biodiversity data, designs a layered food-forest guild for it, and then *grows* it: decades of light competition, water stress, droughts, frosts, nitrogen fixation, allelopathy and underground fungal carbon-sharing, simulated tree by tree and rendered live in the browser.

Built for **CrackleHacks 2026** (theme: *Plants*).

**Live demo: https://verdant-xi-eight.vercel.app**

![Verdant](docs/hero.jpg)

## Why

Food forests (multi-layer, perennial, polyculture plantings) store more carbon, hold more water, host more biodiversity and feed more people per hectare than monoculture orchards. But they're hard to design: *what will this look like in 20 years? Which tree will shade out which? Will figs survive my winters? Will a +2 °C future kill my apples?* Today the answer is "plant it and wait a decade." Verdant lets you find out in seconds, for your actual site.

## What it does

1. **Choose a location.** Spin a 3D globe (land rasterised from Natural Earth, with the real day/night terminator for this moment) and click anywhere. It zooms into a satellite or street map where you drag your actual 48 × 48 m plot into place. You can also search any town or use GPS.
2. **Verdant builds a site model from live open data:**
   | Source | What it provides |
   |---|---|
   | ERA5 reanalysis (via Open-Meteo) | 3,653 days of real daily temperature, rainfall and solar radiation, 2016–2025 |
   | SoilGrids 250 m (ISRIC) | Clay / sand / silt, organic carbon, pH, nitrogen across 5 depth horizons |
   | GBIF | Plant occurrence records near the site |
   | NOAA solar position algorithm | Exact sun elevation and azimuth for any date and time at that latitude |
   From these it derives the **Köppen-Geiger climate class**, **USDA hardiness zone**, **leaf-out and leaf-fall dates**, soil texture class and water-holding capacity.
3. **Auto-design a guild.** 15 species are ranked against the site's climate envelope. The designer picks canopy, sub-canopy and shrub layers and places tall trees on the *poleward* side (worked out from the hemisphere and the sun path) so they never shade the fruit trees.
4. **Watch it grow.** Every simulated year replays a real year of weather from the record. Trees compete, share and die. Events such as droughts, frosts, first harvests, fungal networks forming and juglone poisoning are logged in the Chronicle as they *emerge*, not as scripted events.
5. **Explore three views:**
   - **Canopy:** physically based sky, real-time sun from the ephemeris, seasons, blossom, fruit, autumn colour, falling leaves, snow, fireflies on summer nights.
   - **Underground:** a cut-away soil block coloured from the real SoilGrids horizons, procedural root systems, and the **common mycorrhizal network** drawn as bioluminescent hyphae, with pulses showing carbon flowing from sunlit trees to shaded ones.
   - **Light & sun:** the simulation's own light map projected onto the ground, plus the real solstice and equinox sun paths for that latitude.
6. **Test the future.** Switch the climate scenario to +1.5 °C or +3 °C and watch which species cope.

## Technical architecture

```
            ┌──────────────── main thread ────────────────┐      ┌───── Web Worker ─────┐
 Open-Meteo ┤ site.js: climate normals, Köppen, USDA,     │      │ forest.js            │
 SoilGrids  ┤   phenology, soil texture, NOAA sun         │ ───▶ │  shadow voxel grid   │
 GBIF       ┤ design.js: sun-aware guild layout           │ init │  per-tree growth     │
            │                                             │ step │  water / N / juglone │
            │ world/*.js  (Three.js r188, WebGL2)         │ ◀─── │  mycorrhizal network │
            │   instanced branches, leaves, fruit, roots  │ snap │  geometry export     │
            │   GPU growth, phenology and wind shaders    │ (zero-copy Transferable buffers)
            │   Preetham sky + PMREM IBL + PCF shadows    │      └──────────────────────┘
            │   selective bloom, bokeh, particles         │
            └─────────────────────────────────────────────┘
```

### 1. Tree growth: self-organizing tree model
Each tree is grown with the algorithm from **Palubicki et al., "Self-organizing tree models for image synthesis" (SIGGRAPH 2009)**:
- Every young shoot casts a **pyramid of shadow** into a shared 96×96×64 voxel grid (0.5 m cells). The pyramid is **skewed along the light-weighted mean growing-season sun vector for the site's latitude** (computed by integrating the NOAA ephemeris hour by hour), so at 50°N trees shade their northern neighbours and at the equator shadows fall straight down. A long-range attenuation column (Beer-Lambert-like) lets tall canopies shade the understorey.
- Each bud reads its **light exposure Q**. Q is accumulated **basipetally** (tips → root).
- Resource ∝ Q is distributed **acropetally** with the **extended Borchert-Honda model** (species apical dominance λ).
- Buds grow shoots whose direction blends their heading, the **local light gradient (phototropism)** and **gravitropism**.
- Branches whose light per leaf falls below a species-specific threshold are **shed** (self-pruning, crown shyness and crown raising all emerge on their own).
- Radii follow the **pipe model** (da Vinci's rule, exponent 2.25).

No tree shape is authored by hand. An oak looks like an oak, and a shade-suppressed oak looks different from an open-grown one, purely because of light competition.

### 2. Forest ecology
- **Water:** a 1 m soil-water grid. Supply comes from the year's real rainfall × infiltration × soil water-holding capacity (derived from SoilGrids texture and organic carbon). Each tree's demand comes from its leaf area × a temperature-driven evapotranspiration factor. Overlapping root zones split contested cells proportionally.
- **Nitrogen:** baseline from SoilGrids nitrogen. **Alder and sea buckthorn fix nitrogen** (Frankia symbiosis) and fertilise neighbours' root zones.
- **Allelopathy:** black walnut roots release **juglone**, suppressing sensitive species (apple, blueberry, pine).
- **Climate:** frost below a species' hardiness kills new growth or the whole tree. Growing degree-days, summer heat and soil pH all scale vigour.
- **Mycorrhizal networks:** trees whose root zones overlap and that share a fungal guild (ectomycorrhizal, arbuscular or ericoid; alder bridges ECM and AM) are linked. Carbon flows down the source-sink gradient from well-lit to shaded trees, in proportion to root overlap. (The strength of carbon transfer in real forests is actively debated, see Karst et al. 2023, so Verdant models it as a modest effect and labels it as modelled.)
- **Metrics:** biomass from wood volume × species density (+25% roots) → carbon (×0.47) → CO₂e (×3.667). Also annual harvest, transpiration, canopy cover, leaf-area index, Shannon diversity H′ and network carbon flux.

A 20-tree guild simulates **one year in ~20–60 ms** in a Web Worker. Fast-forwarding ten years takes a fraction of a second.

### 3. Rendering
- **Everything is instanced.** Up to ~300k leaves, ~20k branch segments, fruit, blossom and roots, each drawn in a single call.
- **Growth, phenology and wind run on the GPU.** Vertex-shader patches on Three.js's PBR materials animate new shoots extending from their bud origin, bud break, autumn colour (per-leaf jitter), leaf fall, blossom windows and fruit ripening, all driven by the site's thermally derived leaf-out and leaf-fall dates. The same deformation runs in the shadow depth pass, so shadows grow and sway with the trees.
- **Sun and sky:** the Preetham analytic sky and the directional shadow light follow the real solar ephemeris for the date and time. The image-based lighting is regenerated from the sky with PMREM whenever the sun moves.
- **No image assets.** Bark, the leaf atlas (broad, lobed, needle and lanceolate), blossom and soil noise are all painted procedurally at boot.
- 170k wind-blown grass blades that thin under the canopy using the simulation's light map, procedural mulch rings, snow, falling leaves, fireflies, selective bloom, bokeh in cinematic mode.

## Species
English oak, sweet chestnut, black walnut, Scots pine, silver birch, black alder, apple, sweet cherry, fig, sweet orange, mango, hazel, highbush blueberry, sea buckthorn, arabica coffee. Each has ~40 parameters covering growth architecture, climate envelope, mycorrhizal guild, nitrogen fixation, allelopathy and yield.

## Controls
| | |
|---|---|
| Click ground | Plant the selected species (ring shows its mature crown) |
| Inspect / Fell | Click a tree for its vitals, or cut it down |
| Space | Play / pause |
| F | +10 years |
| U / L | Underground / light views |
| C | Cinematic camera |

## Run it
```bash
npm install
npm run dev
```

## Tech
JavaScript (ES2022), Three.js r188 (WebGL2, custom GLSL), Leaflet, Natural Earth via world-atlas/topojson, Esri World Imagery and OpenStreetMap tiles, Vite, Web Workers, Open-Meteo API (ERA5), ISRIC SoilGrids REST API, GBIF API, BigDataCloud reverse geocoding, Google Fonts (Instrument Serif, Inter, JetBrains Mono). Deployed on Vercel.

## References
- Palubicki, W. et al. (2009). *Self-organizing tree models for image synthesis.* ACM SIGGRAPH.
- Borchert, R. & Honda, H. (1984). *Control of development in the bifurcating branch system of Tabebuia rosea.*
- Shinozaki, K. et al. (1964). *A quantitative analysis of plant form: the pipe model theory.*
- Peel, M. C., Finlayson, B. L. & McMahon, T. A. (2007). *Updated world map of the Köppen-Geiger climate classification.*
- Preetham, A. J., Shirley, P. & Smits, B. (1999). *A practical analytic model for daylight.*
- Hersbach, H. et al. (2020). *The ERA5 global reanalysis.*
- Poggio, L. et al. (2021). *SoilGrids 2.0.*
- Simard, S. W. et al. (1997). *Net transfer of carbon between ectomycorrhizal tree species in the field.* Nature.
- Karst, J. et al. (2023). *Positive citation bias and overinterpreted results lead to misinformation on common mycorrhizal networks in forests.* Nature Ecology & Evolution.
- Saxton, K. E. & Rawls, W. J. (2006). *Soil water characteristic estimates by texture and organic matter.*

Species parameters are approximations from forestry and horticulture literature, tuned for plausible 1–30 year growth. Verdant is an exploratory design tool, not an agronomic guarantee.
