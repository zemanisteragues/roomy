# Back Bay map in v004

The app reads [the bundled map](../lib/v004/map.json) locally. The map needs no account, API key or tile requests in the browser. Uploads do not go to a mapping service.

## What runs in real time

React Three Fiber draws the 3D scene in the browser every frame. Driving and simulated traffic advance in 1/60-second steps. As the camera moves, nearby buildings gain detail. Beyond the mapped area, the app generates blocks from their coordinates so the streets look the same on repeat visits.

The streets and building outlines in Back Bay come from a saved City of Boston extract. They change when you refresh the extract and rebuild. The app has no live traffic feed.

## Source and coverage

The City of Boston publishes both source layers through ArcGIS REST.

- [Boston Segments](https://gisportal.boston.gov/arcgis/rest/services/Infrastructure/OpenData/MapServer/8) supplies street names, centerlines and one-way codes. The extract includes 106 named segments, including public alleys and both carriageways of Commonwealth Avenue. It excludes the turnpike and an unnamed ramp. The direction field retains the original ONEWAY code. FT runs from the first point toward the last. A blank code means the field was empty.
- [DOIT buildings](https://gisportal.boston.gov/arcgis/rest/services/Assessing/DOIT_buildings/MapServer/2) supplies 664 exterior polygons classified as BLDG. Some structures consist of several polygons. The extract removes closing vertices and omits inner courtyards. The height is the roofline above ground from ELEVATION_GROUND_LEVEL, converted from feet to metres. Zero represents missing data. Where a numbered street address is available, it appears without the postal code. Other address fields are blank.

The query covers an 820 by 470 metre rectangle centered near Newbury and Exeter streets. It keeps whole features intersecting that rectangle, so some extend past its edges. The origin, tilt and local projection match [the v002 extract](../lib/v002/back-bay.json). Each path contains pairs of local x and z coordinates in metres. Positive x follows Newbury toward Dartmouth and positive z follows Exeter toward Boylston. Coordinates are rounded to centimetres for compact storage. The rendered streets are straightened for walking and driving.

The City provides these layers as is and can revise them. The simulated facades, entrances, vehicles and apartment tours are illustrative. Linking a tour to a footprint does not verify its owner, location, condition or availability. Use the map for exploration only.

## Refresh the extract

From the room-explorer directory, run the following with network access. The importer uses the Python standard library.

```sh
.venv/bin/python scripts/v004_map.py
```

The importer asks each layer for matching object IDs, fetches geometry in batches and checks each response for missing records before replacing the file. It sorts features by ArcGIS object ID and prefixes that ID with `b` for a footprint or `s` for a street segment. These IDs keep tour links stable across reloads of the same extract. A city dataset replacement can change the IDs. Compare the addresses and footprints for saved tours when refreshing the map. Rebuild the app for production after a refresh.
