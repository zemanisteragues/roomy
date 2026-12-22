# Boston streets and terrain in v006

[Back Bay](v005-map.md), Beacon Hill, the South End, South Boston and [UMass Boston](v005-campus.md) now share [one geographic extract](../public/v006/boston.json). The 6.8 km × 6.6 km rectangle covers 44.88 km² including water. Its land and simulated bridge decks cover about 33.64 km². This area includes buildings and other obstacles.

The [importer](../scripts/v006_map.py) uses the Columbia Point origin at 42.314° N, 71.0385° W. Coordinates are metres east and south of that point. The map extends from −5,600 to 1,200 on X and from −5,600 to 1,000 on Z. The Back Bay streets follow their surveyed curves here. The City of Boston supplies the vector geometry. Elevation comes from a separate terrain dataset.

## How the map is built

| Layer | Processing | Saved result |
| --- | --- | --- |
| [Boston Land](https://gisportal.boston.gov/arcgis/rest/services/Basemaps/basemap_IPS/MapServer/22) | Clip the shoreline to the map rectangle, retain islands and inland water, then simplify with a 6 cm tolerance. Add the crossing surfaces described below. | 40 rings in `land` |
| [Boston Segments](https://gisportal.boston.gov/arcgis/rest/services/Infrastructure/OpenData/MapServer/8) | Keep named road paths and direction codes, omit turnpike segments, clip at the map edges and add two campus access drives. | 7,562 street segments spanning about 626 km of centreline |
| [DOIT buildings](https://gisportal.boston.gov/arcgis/rest/services/Assessing/DOIT_buildings/MapServer/2) | Keep `BLDG` exterior outlines and numbered addresses. Convert height above ground from feet to metres. A zero height means the survey lacks a measurement. | 34,339 building outlines, including 30,858 with an address or campus label |

**Water crossings.** A street can cross a water polygon or graze the shoreline. For these segments the importer extends the playable surface to the simulated road width plus 2 m on each side. It joins adjacent spans before checking that they connect to land. The `bridges` field lists the 32 affected street segment IDs. Several IDs may refer to one bridge. The outlines approximate a continuous walking and driving surface. There is no separate lower level for travel underneath. Use even-odd fill for `land` so a pond stays open and an island in the pond remains solid.

**I‑93 North at Broadway.** The two-dimensional survey has I‑93 North and Frontage Road swapping sides twice within about 70 m. To fit them on one playable surface, the importer moves part of the northbound highway inland. It preserves both ends of the highway segment and the Frontage Road junctions. This is an in-game approximation of the interchange. Traffic, lane markings, the minimap and the terrain use that same layout. Compare [I‑93 North](../screenshots/v006/interstate.jpg) with [Frontage Road along the water](../screenshots/v006/frontage.jpg).

**Buildings.** One building can have several outlines. The importer keeps one outer ring per city ID, retaining the largest part after clipping. It drops parts under 1 m² and buildings entirely outside the land surface. Most footprints use an 8 cm simplification tolerance and 10 cm coordinate rounding. Detailed campus and demo footprints retain centimetre coordinates. Survey accuracy can differ from the precision of the saved coordinates.

**Campus changes.** The importer reuses the [v005 campus exclusions and access drives](../scripts/v005_campus.py) and [six approximate replacement footprints](../scripts/v005_campus_updates.py) based on the [university visitor map](https://www.umb.edu/media/umassboston/content-assets/documents/pdfs/UMassBoston-campusmap.pdf). All five v005 demo building IDs remain in the snapshot. Interior plans and listing information are separate from these outlines.

## Terrain and slopes

The [elevation importer](../scripts/v006_elevation.py) requests a floating-point raster from the [USGS 3DEP elevation service](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer). See the [USGS service description](https://www.usgs.gov/news/technical-announcement/new-elevation-map-service-available-usgs-3d-elevation-program). It places the 1,701 × 1,651 samples at 4 m intervals, extending the request half a cell past each map edge to align the centres. It checks the raster extent and values before applying a median filter and Gaussian smoothing. Before interpolation, the importer limits abrupt changes along each grid axis to a 17% grade. This softens pits and abrupt cuts that would bounce a car.

The importer interpolates the surface onto a 2 m grid of 3,401 × 3,301 vertices. This spacing describes the game mesh. Neither the interpolation nor the stored centimetre units increase the underlying survey accuracy. A single surface represents roads, tunnels and bridges. There is no drivable lower level beneath a crossing.

The raw height grid often follows the water under a bridge. The importer estimates deck height from inland elevations, with a 2.1 m minimum over open water. It smooths a shared profile across both lanes and blends the connecting roads into the approaches. The banks taper below sea level beyond the shoulders. Two inland ponds use [local water levels](../public/v006/ponds.json) derived from their rims so the surrounding hills remain intact. The deck elevations are estimates. The [Broadway stop](../screenshots/v006/broadway.jpg) shows how the road, parapets and approaches meet.

The client unpacks [terrain.gz](../public/v006/terrain.gz), a grid of signed 16-bit centimetre values stored as differences along each row. [Height sampling](../lib/v006/terrain.ts) uses the same triangle diagonals as the nearby visible surface. The car samples all four wheel positions for pitch and roll. The walker, traffic, camera, click targets and entrance thresholds use the same terrain. The grade display compares the ground 3 m ahead with the ground 3 m behind. Turn around on a hill to see the sign change.

## What runs in the browser

The browser loads the street and building data and compressed elevation grid once per page session. The elevation build writes a shared content identifier to `public/v006/revision.json`. The browser includes it when requesting the streets, heights and overview. The browser renders the scene in real time. Reload an open tab after a map update. Map coverage is bounded by the local extract. Crossing a tile boundary updates the visible detail without a request to Boston or USGS. Expanding coverage beyond this rectangle requires a new extract.

- The [ground renderer](../components/v006/ground/relief.ts) keeps a 9 × 9 area of 64 m tiles around the camera. The more distant surface uses larger triangles at 16 m intervals, with extra vertices along the inner edges to meet the detailed grid.
- The [building renderer](../components/v006/Architecture.tsx) fits foundations to the slope and adds detailed facades, steps and doors nearby. Blocks farther away use simpler shapes and grouped window shading for the skyline. Street signs, trees, lighting, water, landmarks, traffic and building finishes are simulated.
- The [sun](../lib/v006/sun.ts) updates street shadows every active frame. Two overlapping shadow maps cover the foreground and the road ahead. Aligning each map to its pixel grid keeps shadows steady as the camera moves. Touch devices with a coarse pointer use a smaller shadow texture.
- The [car](../components/v006/vehicle/body.ts) leans into acceleration, braking and cornering. It has separate running, brake and reverse lights, and low beams illuminate the road after dark. Reflections on its paint and glass come from a panorama that shifts with travel.
- The [walker](../components/v006/walker/footing.ts) samples the slope under each boot and bends each knee independently to stay upright. Try standing across the slope at [HarborWalk](../screenshots/v006/waterfront.jpg). Nearby pedestrians also adjust their steps to the pavement.
- [Sidewalk routes](../lib/v006/sidewalks.ts) stop short of intersecting roads and other obstructions. The [traffic simulation](../lib/v006/traffic.ts) checks the same pedestrian positions that appear on screen. Drivers brake for walkers and for the rotated outline of your car, even after you get out. Other drivers [queue behind the parked car](../screenshots/v006/parked.jpg) until it moves. The chase camera shortens its following distance when a vehicle would block the view.
- Pedestrians [step around the player](../screenshots/v006/sidewalk.jpg) where the pavement is clear and turn back if space runs out. The [clearance checks](../lib/v006/clearance.ts) use the same positions for walking, sprinting, click-to-walk and placing a car. When you drive or reverse into a pedestrian’s path, the car slows, lights its brake lamps and resumes once the way is clear if you keep pressing the accelerator. Each movement step checks the rotated car against nearby walkers, including when a corner swings out during a turn.
- The map uses [a shaded overview](../public/v006/atlas.webp) and draws nearby street and building shapes at closer zoom levels. The [route finder](../lib/v006/directions.ts) connects the player and a selected home through nearby streets. It skips blocked spans, favours wider streets and permits travel in either direction. If a road cannot be reached within 250 m on the same shore, the suggestion can be unavailable. The line is an in-game guide for manual driving.

## Time, weather and performance

Press **T** or tap the clock for [Time and weather](../screenshots/v006/mobile-weather.jpg). Pick dawn, day, dusk or night, or scrub to a minute of the day. **Day cycle** advances 24 hours in 12 minutes of active outdoor play. The clock pauses in menus and interiors. The browser remembers the selected settings in local storage under `roam.sky`.

Clear skies, cloud cover, rain, fog and snow are [local simulations](../lib/v006/atmosphere.ts). They do not use a live forecast. The sky, fog, building lights, street lamps, vehicle lights and pavement respond together. Rain and snow share one particle mesh around the camera. The weather changes visibility and surface appearance. Tire grip stays the same.

The [frame budget](../lib/v006/quality.ts) caps the 3D image at 2.15 million pixels on desktop and 1.18 million for coarse pointers. If average frame time exceeds 21 ms for two consecutive sampling windows, it reduces resolution in steps. It restores detail after sustained recovery. Text and controls stay at screen resolution. The renderer batches distant windows and street lighting and reuses terrain buffers while updating nearby tiles.

## Rebuild and check

From `room-explorer`, complete the [local setup](../README.md#try-it) first. The following commands use [uv](https://docs.astral.sh/uv/) for the map importer's isolated Shapely dependency and the project's Python environment for the elevation grid and overview.

```sh
npm run prepare:v006
npm run test:logic
npm run test:v006
```

The first run needs Internet access. For each layer, the importer requests intersecting IDs, downloads up to 190 geometries per batch and checks each response against the requested IDs. It caches the index and verified batches under `.cache/v006/gis/`. Subsequent runs with a complete cache and installed dependencies can work offline. To refresh city data, run `uv run --script scripts/v006_map.py --refresh` followed by `.venv/bin/python scripts/v006_elevation.py`. To request fresh heights as well, move the cached `.cache/v006/dem-*.tif` out of that directory before running the elevation script.

Before replacing the snapshot, the script checks ID uniqueness, the five demo sites, footprint geometry and street coverage on land. It also checks that street endpoints connect Campus Center Drive to Newbury Street in either direction. This checks network connectivity only. It cannot establish vehicle clearance or account for construction, access restrictions or one-way rules.

After a refresh, check saved home addresses and campus adjustments against the new records. Rebuild any terrain or map imagery derived from the vector geometry so that water boundaries and crossings agree.

The logic suite checks height continuity at tile edges, uphill and downhill movement, vehicle clearance on Congress Street, routes between Back Bay and the campus and access from every stop to the five demo homes. The tests also sample grades on all 32 crossing segments, walk both ways along sidewalks at the 13 stops, and check parked and stopped cars at different angles. The browser check drives both sides of the I‑93 and Frontage Road interchange and visits both hills, two crossings, the waterfront and a furnished apartment, and switches time and weather on desktop and mobile. On the Beacon Street drive it checks that both shadow projections stay aligned to the pixel grid and update as the car moves at 14 m/s or faster. Run `npm run walkthrough:v006` to record [the tour](../screenshots/v006/tour.mp4) as well.

With a production build running, use `node tests/v006-performance.mjs` to repeat the 18-second Beacon Street drive in clear daylight and rainy darkness at 1440 × 900. It measures the interval between outdoor renders, reports median and 95th-percentile frame time, and lists render widths to show any resolution adjustments. Run it separately from video recording.
