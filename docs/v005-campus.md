# UMass Boston and Columbia Point in v005

The [local campus map](../lib/v005/campus.json) covers a 2.70 km by 1.85 km rectangle that includes the University of Massachusetts Boston, Harbor Point, the JFK Presidential Library and Museum, and part of Dorchester. The rectangle includes water. Its origin is 42.314° N, 71.0385° W. Coordinates measure metres east and south of that point. The campus retains the curved streets of Columbia Point and uses its own coordinates, separate from the [Back Bay map](v005-map.md).

## Data and approximations

- The City's [Boston Land layer](https://gisportal.boston.gov/arcgis/rest/services/Basemaps/basemap_IPS/MapServer/22) supplies the shoreline. The importer clips the outer boundary to the covered rectangle and removes repeated vertices. The saved outline has 1,057 vertices. The Harborwalk in the scene follows a line offset inland from this outline.
- The City's [Boston Segments layer](https://gisportal.boston.gov/arcgis/rest/services/Infrastructure/OpenData/MapServer/8) provides 437 named street segments, including University Drive, Mount Vernon Street and Bianculli Boulevard. Segments crossing the survey edge retain their full geometry. Road widths, surface markings and traffic are simulated.
- The City's [DOIT buildings layer](https://gisportal.boston.gov/arcgis/rest/services/Assessing/DOIT_buildings/MapServer/2) supplies 2,152 retained building outlines. These are building parts, so a single complex can have several outlines. The extract keeps exterior rings and converts the survey's height above ground from feet to metres. A zero height indicates missing data.
- The municipal building layer includes older campus geometry such as the podium and former science building across the quad. The [importer](../scripts/v005_campus.py) omits 20 obsolete, conflicting or offshore parts. The [UMass Boston visitor map](https://www.umb.edu/media/umassboston/content-assets/documents/pdfs/UMassBoston-campusmap.pdf) guides the illustrated paths, two access drives and [six approximate replacement outlines](../scripts/v005_campus_updates.py) for University Hall, the Integrated Sciences Complex, West Garage, both residence halls and the Edward M. Kennedy Institute. Heights on those six outlines are estimates. The resulting map contains 2,158 outlines and 439 road segments.

The scene illustrates the area for exploration. Building access, traffic, construction conditions and landscaping can differ from the real campus.

## Refresh and verify

From the `room-explorer` directory, use the following commands. Refreshing requires internet access. Viewing the saved map works locally.

```sh
.venv/bin/python scripts/v005_campus.py
node --test tests/v005-shoreline.test.mjs
```

The importer requests the city features by ID, checks each batch, then replaces only the saved campus extract. Review the exclusion list against refreshed survey IDs and check the campus updates for any structures added to the survey. The tests check the land boundary and sample both edges of University Drive and the two illustrated access roads at intervals of one metre or less. Rebuild and restart the production app after a refresh.
