# Devpost submission: Verdant

**Project name:** Verdant

**Tagline (elevator pitch):** A real-world digital twin for food forests. Pick any spot on Earth, design a forest, and watch 30 years of growth, competition and underground fungal networks unfold in seconds.

**Links**
- Live demo: https://verdant-xi-eight.vercel.app
- Source: https://github.com/luvudeshi/verdant *(must be made public before submitting)*

---

## Inspiration
Food forests are layered, perennial gardens that mimic a woodland edge: nut trees above, fruit trees below, berry shrubs and nitrogen fixers in between. They store far more carbon, hold more water and support more life than monoculture orchards, while still feeding people. But designing one is a 20-year gamble. Will this fig survive my winters? Will the walnut poison the apples? Which tree will shade out which? We wanted a tool that answers those questions *for your actual piece of land* before you dig a single hole.

## What it does
- **Pick any place on Earth.** Spin a 3D globe that shows the real day/night line for this moment, click a spot, and drag your actual 48 × 48 m plot into place on a satellite map. Verdant then builds a site model from live open data: 10 years of daily ERA5 weather (3,653 days), SoilGrids soil profiles across 5 depth horizons, GBIF plant records, and the NOAA solar ephemeris. It classifies the Köppen-Geiger climate and USDA hardiness zone, and derives real leaf-out and leaf-fall dates from the temperature record.
- **Auto-design a guild.** It ranks 15 species against that climate and lays out canopy, sub-canopy and shrub layers, with tall trees on the *poleward* side (from the sun path) so they never shade the fruit trees.
- **Grow it.** Each simulated year replays a real year of that site's weather. Every tree competes for light in a shared 3D voxel grid and for water in a soil grid. It is fed by nitrogen-fixing neighbours, poisoned by walnut juglone, killed by frost or drought, and linked to others through mycorrhizal fungal networks that move carbon from sunlit trees to shaded ones. A live dashboard tracks CO₂ stored, harvest (and how many people it feeds), transpiration, canopy cover, biodiversity (Shannon H′) and fungal carbon flux. A "Chronicle" logs the events as they *emerge*: droughts, first harvests, a network forming, a tree shaded out.
- **Three views.** *Canopy*, with seasons, blossom, fruit, autumn colour, falling leaves, snow and fireflies. *Underground*, with real soil horizons, root systems and the glowing fungal network. *Light & sun*, with the simulation's light map and the real solstice sun paths for that latitude.
- **Test the future.** Shift the real weather record by +1.5 °C or +3 °C and see which species survive.

## How we built it
- **Tree growth:** the self-organizing tree model from Palubicki et al. (SIGGRAPH 2009). Shoots cast pyramids of shadow into a voxel grid, buds read their light, resource is accumulated from tips to root and redistributed with the Borchert-Honda model, shoots bend toward light (phototropism) and away from gravity, unproductive branches are shed, and radii follow the pipe model. No tree shape is hand-made: every branch emerges from competition for light. The shadow cone is skewed along the site's real mean sun vector, which we integrate hour by hour from the solar ephemeris.
- **Ecology:** water supply from real rainfall and soil water-holding capacity (Saxton-Rawls-style estimate from SoilGrids texture and organic carbon), split between overlapping root zones. Nitrogen fixation from alder and sea buckthorn. Juglone allelopathy. Frost and heat limits. Mycorrhizal guilds (ECM, AM, ericoid; alder bridges two). Carbon accounting from wood volume × species density.
- **Performance:** the whole simulation runs in a **Web Worker**. A 20-tree forest steps one year in ~20–60 ms, and geometry is handed to the GPU as zero-copy transferable buffers.
- **Rendering (Three.js / WebGL2 / custom GLSL):** ~300k instanced leaves and ~20k branch segments. **Growth, phenology and wind are animated entirely in vertex shaders**: new shoots extend from their buds, leaves bud, turn and fall per-leaf on the site's real dates, and blossom and fruit appear and ripen. The shadow pass runs the same deformation. A Preetham physical sky and shadowed sunlight follow the real sun position for the date and hour, with image-based lighting regenerated from the sky. All textures (bark, leaf atlas, blossom, soil) are painted procedurally, so there are **zero image assets**. 170k grass blades thin out under the canopy using the simulation's light map. Selective bloom, bokeh, snow, falling leaves and fireflies.
- **Stack:** JavaScript, Three.js, Vite, Web Workers, Open-Meteo (ERA5), ISRIC SoilGrids, GBIF, Vercel.

## Challenges we ran into
- **Calibrating a SIGGRAPH growth model to real ecology.** The Borchert-Honda apical-dominance term compounds at every branch point, so tiny changes turned oaks into telephone poles. We tuned it headlessly in Node against plausible 20-year heights and trunk diameters for each species.
- **Understorey shading.** A pure shadow pyramid stops a few metres below the leaves, so tall canopies didn't shade shrubs. We added a long-range attenuation column along the sun direction.
- **HDR bloom washing out the sky.** We made bloom selective: only the underground network and fireflies glow.
- **Slow and patchy public APIs.** Every data source runs in parallel with a timeout and a scientifically sensible fallback (for example, a climate-based soil estimate where SoilGrids masks urban land).

## Accomplishments we're proud of
- Trees that look like their species *without being modelled by hand*, and that change shape depending on their neighbours.
- A full year of a whole forest's light, water, nitrogen and fungal carbon budgets in tens of milliseconds, while rendering at interactive frame rates.
- Every number on screen traces back to real data for that coordinate.

## What we learned
How much of a tree's form comes down to light; how Köppen climate classes are actually computed; that the "wood wide web" is real but its carbon-sharing role is scientifically contested (we model it conservatively and say so); and a lot about GPU instancing and shader-based animation.

## What's next
- Per-species validation against forestry growth-and-yield tables.
- Real elevation and slope, plus a microclimate from terrain shading.
- Export a planting plan (species, coordinates, spacing) as a printable PDF.
- More species, including region-specific native plants suggested from the GBIF records.

## Built with
javascript · three.js · webgl · glsl · leaflet · natural-earth · vite · web-workers · open-meteo · era5 · soilgrids · gbif · vercel

---

# Demo video script (about 2:40)

Record the screen at 1080p (macOS: Cmd + Shift + 5) in a full-screen browser at https://verdant-xi-eight.vercel.app. Read the voiceover live or record it afterwards.

| Time | On screen | Voiceover |
|---|---|---|
| 0:00–0:15 | Landing page with the demo forest drifting behind it | "Food forests store more carbon and feed more people than orchards, but designing one is a twenty-year gamble. Verdant lets you see the next thirty years first." |
| 0:15–0:35 | Click **Pick a spot on the globe**, spin it, click a place; the satellite map zooms in; drag the plot onto a field; **Grow a forest here**. The loading list fills in | "I pick any place on Earth. Verdant pulls ten years of real daily weather, the soil profile, local plant records, and the exact solar ephemeris. It works out the climate class, hardiness zone and when leaves come out and fall." |
| 0:35–0:50 | The guild appears; hover the palette's suitability scores | "It ranks fifteen species against that climate and designs a layered guild, with tall nut trees on the north side so they never shade the fruit trees." |
| 0:50–1:20 | Press ▶ at 2×. Spring blossom → summer → autumn colour and falling leaves → snow. Then **+10 years** | "Every year replays a real year of weather. These trees aren't modelled by hand. They grow using a SIGGRAPH self-organizing tree algorithm, competing for light in a 3D shadow grid, bending toward gaps and shedding branches that don't pay for themselves. Ten years takes a fraction of a second, in a background worker." |
| 1:20–1:40 | Point at the dashboard and the Chronicle | "The dashboard tracks carbon, harvest, water and biodiversity. Events emerge on their own: a drought year, a first harvest, black walnut juglone suppressing an apple." |
| 1:40–2:05 | Click **Underground** | "Underground, the soil layers come from real survey data. These glowing threads are the mycorrhizal network. Trees sharing a fungal guild are linked, and the pulses are carbon moving from sunlit trees to shaded ones." |
| 2:05–2:20 | Click **Light & sun**, drag the ☀ hour slider | "This is the light map the simulation actually uses, with the real solstice sun paths for this latitude." |
| 2:20–2:35 | Switch the scenario to **+3 °C**; Fell a tree with the axe | "And I can test the future: shift the climate three degrees and see which species survive, or fell a tree and watch its neighbours lose their support." |
| 2:35–2:45 | Press **C** for cinematic mode, slow orbit | "Verdant: design the forest before you plant it." |

**Gallery images to upload:** `docs/hero.jpg`, plus screenshots of the underground view, the light map view and the loading screen (take them at full screen).
