# Boston streets and crossings in v007

Open [v007](http://127.0.0.1:3000/v007), press **M**, choose **Places** and jump to a stop. Press **V** to take the wheel. Hold **W** to accelerate and **Space** to brake. Hold **Shift** for the [handbrake](v007.md#driving-physics). Traffic lights control the other drivers. You can still drive either way and leave the road on open land.

| Stop | What to try |
| --- | --- |
| Back Bay | Face the Newbury and Exeter intersection. Watch a signal cycle, then follow a pedestrian from the raised sidewalk across the stripes. |
| I-93 North | Drive toward the overhead sign. Look down to the right at the street and water below. Continue over the junction and down the north ramp. |
| Underpass | Drive along Frontage Road beneath the same highway. Follow the road to the right after Broadway. The car stays on the lower roadway. |
| Tunnel | Drive down the southbound approach, through both portals and back into daylight. Try rain or snow with **T**. |
| Broadway | Compare the slope of the channel crossing with the height of the separate highway deck to the west. |

## How the road levels work

The [city builder](../lib/v006/city.ts) applies the new geometry when it creates a v007 city. The [v006 layout](v006-map.md) stays available at its own route. Most Boston streets and the earlier coastal crossings still use a single terrain surface. The viaduct and tunnel are local demonstrations. Their grades, clearances, supports, signs and signal timings are estimates for the simulation. They should not be used for travel planning.

### Elevated I-93 North

The [road model](../lib/v007/roads.ts) restores the original City of Boston centreline of segment s18529 before the sideways adjustment used by v006. Both ends still match the neighbouring road records. A roughly 544 m deck rises from one approach, levels off at 12.48 m in game coordinates, then descends at the other end. The height is relative to the map datum. It varies in relation to the changing ground below.

The [viaduct mesh](../components/v007/Roads.tsx) uses the same distances along the centreline as the wheel and camera samples. Continuous side barriers constrain the upper level. Columns and abutments block movement on the lower level. The builder moves columns sideways or skips them when their footprints would interfere with a travel lane or sidewalk.

A pair of horizontal coordinates alone no longer identifies a unique road. The player enters the upper level from a ramp or a map jump onto the deck. The level remains unchanged through the overlapping section. The [traffic simulation](../lib/v006/traffic.ts) tracks each driver's lane independently. Collision checks and camera avoidance ignore cars on the other level. The [route finder](../lib/v006/directions.ts) joins roads at shared survey vertices, so a crossing underneath the highway does not create a shortcut onto it.

### I-93 South tunnel

The southbound tunnel follows segment s18898. The road model lowers the decoded terrain grid in memory, eases the approaches into the surrounding slope and blends the sides of the cut into the adjacent ground. The [lining](../components/v007/RoadTunnel.tsx) covers 66 m between the 92 m and 158 m positions along the path. Walls, overhead lights and clearance signs use the same path. The road shader and precipitation share a mask at the portals. This short tunnel has a closed roof and a single playable level.

### Route hints on separate shores

East Boston and Logan Airport have their own road connections in this extract. The map can suggest local routes between them. A route hint can begin or end up to 250 m from a pin if the driveway is disconnected. To move between downtown and those stops, use the map. The game does not simulate the real harbor tunnels.

### Sidewalks and intersections

The [curb renderer](../components/v007/RoadCurbs.ts) samples the edges of eligible roads and builds raised sections up to 11.2 cm high. They taper down toward crossings. Each section belongs to one nearby terrain tile and shares its material. The [junction model](../lib/v007/traffic.ts) supplies crossing positions, stop bars, pedestrian phases and signal poles. The pavement markings and simulated drivers refer to the same intersection approaches.

## Checks after a map refresh

Run these commands from the project directory.

```sh
node --test tests/v007-roads.test.mjs tests/v007-traffic.test.mjs
npm run typecheck
```

The [road tests](../tests/v007-roads.test.mjs) sample all three paths across the elevated road, compare the mesh with the height function, check support and sidewall collisions, route from both levels, drive through the tunnel and verify the lowered crossing at Newbury Street. After a survey update, check segment IDs, endpoints and the portal positions before enabling a changed alignment.

With the app running, use `node tests/v007-crossings.mjs` to compare the car's elevation on both roads in Chrome, drive through both tunnel portals and save screenshots to `screenshots/v007`. Set `ROAM_SHOTS` to choose another capture directory.
