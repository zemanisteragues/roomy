# Boston in v005

The [local map](../lib/v005/map.json) covers 2,010 by 870 metres of Boston around Back Bay, about 4.5 times the area queried in v004. The browser draws the city and simulates traffic in real time from this saved extract. It needs no map key, live traffic feed or network tiles. Uploading a home does not send images to the City.

## Coverage

| Feature | v004 | v005 |
| --- | ---: | ---: |
| Named street segments in the extract | 106 | 507 |
| Building polygons in the extract | 664 | 2,483 |
| Street axes in the simulation | 10 | 21 |
| Simulated intersections | 25 | 110 |
| Selectable entrances | 528 | 1,861 |

The original four demo entrances keep their positions. All 528 previously selectable building IDs still have entrances. Adding a home to another footprint requires a photo and a chosen entrance. A footprint alone gives no information about the apartment’s interior or availability.

## Street and building geometry

The City of Boston’s [Boston Segments](https://gisportal.boston.gov/arcgis/rest/services/Infrastructure/OpenData/MapServer/8) layer supplies the street paths, names and direction codes. The import distinguishes Charlesgate East and West, keeps public alleys and excludes unnamed roads and turnpike segments.

The City’s [DOIT buildings](https://gisportal.boston.gov/arcgis/rest/services/Assessing/DOIT_buildings/MapServer/2) layer supplies exterior polygons with the BLDG classification. The import keeps numbered street and avenue addresses when available and converts roofline height above ground from feet to metres. A height of zero indicates a missing measurement. Some buildings have multiple polygons. The extract omits courtyard rings.

The origin and orientation match [the earlier Back Bay projection](../lib/v002/back-bay.json). Coordinates use metres along Newbury toward Dartmouth for positive X and along Exeter toward Boylston for positive Z. The query extends from −1,100 to 910 on X and −440 to 430 on Z. The source extract retains features that extend across those boundaries.

[The simulation](../lib/v005/site.ts) straightens 11 cross streets and 10 parallel streets into a connected grid. It uses both Commonwealth Avenue carriageways and extends shorter streets across blocks. The map shows additional survey paths. Traffic and guided routes use a single direction per axis, derived from one-way segments where available. Expect differences near ramps, curved streets and the edge of the grid.

The renderer fits footprints inside their blocks to keep streets and sidewalks clear. When an edge would fold back along a sidewalk, the renderer simplifies that boundary. If walls would cross, it scales the original shape into the available rectangle, keeping its concave corners intact. It draws 2,452 footprints after excluding tiny and outlying results. The app checks the middle of each facade for a clear sidewalk approach. On long walls it can also place a door 1.2 metres from a corner. Facades and doors are illustrative. Blocks beyond the survey use coordinate-based procedural generation.

## Refresh and check

From the room-explorer directory, run the importer with internet access and then check the map.

```sh
.venv/bin/python scripts/v005_map.py
node --test tests/v005-map.test.mjs
```

The Python importer requests IDs first, retrieves geometry in small ordered batches and verifies each response before replacing the local file. City datasets can change over time. Review saved home IDs and addresses after a refresh, then rebuild and restart the production app.
