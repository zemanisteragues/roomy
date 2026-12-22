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

**Buildings.** One building can have several outlines. The importer keeps one outer ring per city ID, retaining the largest part after clipping. It drops parts under 1 m² and buildings entirely outside the land surface. Most footprints use an 8 cm simplification tolerance and 10 cm coordinate rounding. Detailed campus and demo footprints retain centimetre coordinates. Survey accuracy can differ from the precision of the saved coordinates.

**Campus changes.** The importer reuses the [v005 campus exclusions and access drives](../scripts/v005_campus.py) and [six approximate replacement footprints](../scripts/v005_campus_updates.py) based on the [university visitor map](https://www.umb.edu/media/umassboston/content-assets/documents/pdfs/UMassBoston-campusmap.pdf). All five v005 demo building IDs remain in the snapshot. Interior plans and listing information are separate from these outlines.

## Terrain and slopes

The [elevation importer](../scripts/v006_elevation.py) requests a floating-point raster from the [USGS 3DEP elevation service](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer). See the [USGS service description](https://www.usgs.gov/news/technical-announcement/new-elevation-map-service-available-usgs-3d-elevation-program). It places the 1,701 × 1,651 samples at 4 m intervals, extending the request half a cell past each map edge to align the centres. It checks the raster extent and values before applying a median filter and Gaussian smoothing. This softens pits and abrupt cuts that would bounce a car.

The importer interpolates the surface onto a 2 m grid of 3,401 × 3,301 vertices. This spacing describes the game mesh. Neither the interpolation nor the stored centimetre units increase the underlying survey accuracy. The ground follows a single surface, with approximate bridge decks raised to at least 2.1 m along their centrelines and blended into the banks. The shoreline mask lowers the seabed below the water plane. Stacked roads, tunnels and routes under bridges are approximations.

The client unpacks [terrain.gz](../public/v006/terrain.gz), a grid of signed 16-bit centimetre values stored as differences along each row. [Height sampling](../lib/v006/terrain.ts) uses the same triangle diagonals as the nearby visible surface. The car samples all four wheel positions for pitch and roll. The walker, traffic, camera, click targets and entrance thresholds use the same terrain. The grade display compares the ground 3 m ahead with the ground 3 m behind. Turn around on a hill to see the sign change.

## What runs in the browser

The browser loads the street and building data and compressed elevation grid once per page session. It renders the scene in real time. Map coverage is bounded by the local extract. Crossing a tile boundary updates the visible detail without a request to Boston or USGS. Expanding coverage beyond this rectangle requires a new extract.

- The [ground renderer](../components/v006/ground/relief.ts) keeps a 9 × 9 area of 64 m tiles around the camera. The more distant surface uses larger triangles at 16 m intervals, with extra vertices along the inner edges to meet the detailed grid.
- The [building renderer](../components/v006/Architecture.tsx) fits foundations to the slope and adds detailed facades, steps and doors nearby. Blocks farther away use simpler shapes and grouped window shading for the skyline. Street signs, trees, lighting, water, landmarks, traffic and building finishes are simulated.
- The [sun](../lib/v006/sun.ts) updates street shadows every active frame. Two overlapping shadow maps cover the foreground and the road ahead. Aligning each map to its pixel grid keeps shadows steady as the camera moves. Touch devices with a coarse pointer use a smaller shadow texture.
- The [car](../components/v006/vehicle/body.ts) uses separate running, brake and reverse lights. Reflections on its paint and glass come from a panorama that shifts with travel.
- The [walker](../components/v006/walker/footing.ts) samples the slope under each boot and bends each knee independently to stay upright. Try standing across the slope at [HarborWalk](../screenshots/v006/waterfront.jpg). Nearby pedestrians also adjust their steps to the pavement.
- The map uses [a shaded overview](../public/v006/atlas.webp) and draws nearby street and building shapes at closer zoom levels. The [route finder](../lib/v006/directions.ts) connects the player and a selected home through nearby streets. It skips blocked spans, favours wider streets and permits travel in either direction. If a road cannot be reached within 250 m on the same shore, the suggestion can be unavailable. The line is an in-game guide for manual driving.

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

The logic suite checks height continuity at tile edges, uphill and downhill movement, vehicle clearance on Congress Street, routes between Back Bay and the campus and access from every stop to the five demo homes. The browser check visits both hills, the bridge, the waterfront and a furnished apartment. On the Beacon Street drive it checks that both shadow projections stay aligned to the pixel grid and update as the car moves at 14 m/s or faster. Run `npm run walkthrough:v006` to record [the tour](../screenshots/v006/tour.mp4) as well.
