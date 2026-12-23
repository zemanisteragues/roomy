# Roam

[Boston in v008](http://127.0.0.1:3000/v008) · [Living Boston in v007](http://127.0.0.1:3000/v007) · [Explore Boston in v006](http://127.0.0.1:3000/v006) · [UMass Boston in v005](http://127.0.0.1:3000/v005/umass) · [Explore on foot or by car in v005](http://127.0.0.1:3000/v005) · [Back Bay homes in v004](http://127.0.0.1:3000/v004) · [Free roam in v003](http://127.0.0.1:3000/v003) · [Explore Boston in v002](http://127.0.0.1:3000/v002) · [Object-based reconstruction](http://127.0.0.1:3000/v001) · [Original viewer](http://127.0.0.1:3000/)

A local Next.js and React Three Fiber viewer for a photo-derived 3D room. Walk at eye level, drive a miniature rally car, or inspect and download the textured mesh. The Python service uses Depth Anything V2 Small and ONNX Runtime on the CPU.

[Watch a walkthrough](screenshots/walkthrough.mp4) · [View the screenshots](screenshots/) · [Read the Zemanister architecture review](docs/zemanister.md)

![Garden Villa in walking mode](screenshots/villa.jpg)

## Try it

The nine demo GLBs, thumbnails and scene manifest are in `public/scenes`. They load without a model download. In the prepared workspace run `npm run dev` from this directory, then open [Roam](http://127.0.0.1:3000). The launcher starts Next.js and FastAPI together on loopback. Stop it with Ctrl+C.

For a fresh setup on macOS or Linux, use Node 22.13+ or 24, Bun, uv, Python 3.12 and a browser with WebGL 2. The verified setup used Node 24 and Python 3.12 on Apple silicon.

```sh
bun install --frozen-lockfile
uv venv --python 3.12
uv pip install -r backend/requirements.lock
.venv/bin/python -m backend.depth
npm run dev
```

The last Python command prefetches the 27 MB checkpoint into `backend/models`. The first reconstruction also fetches it automatically if missing. The download is pinned to a revision and checked against a SHA-256 digest. Use `backend/requirements.txt` for compatible version ranges on platforms without the exact locked wheels.

## Boston in v008

[Open v008](http://127.0.0.1:3000/v008) or [start in the Daylight Suite](http://127.0.0.1:3000/v008?tour=demo-daylight). Press **Q** for graphics, choose a 60 or 120 FPS target and turn on **Show FPS and resolution**. Press **V** to drive, **W** to accelerate and **T** to try rain at night.

v008 keeps the v007 Boston map and homes. It adds smoother camera movement between physics updates, advance loading of terrain, new asphalt shading and lighting from the room panorama. The browser uses WebAssembly SIMD for terrain decoding and can use WebGPU for room lighting. Both have fallbacks.

Try the [new driving physics](docs/v008.md#driving-physics) at **Map → Places → Underpass**. Accelerate into a turn, tap **Shift** to slide and steer into the slide to catch it. Press **B** to compare the GT, sedan and SUV. Watch the [handbrake turn](screenshots/v008/handbrake.mp4) or the [jump down the embankment](screenshots/v008/embankment.mp4).

To [try water entry](docs/v008.md#drive-into-the-bay), open **Map → Places → HarborWalk**. Press **V** and hold **W + D** to drive into the bay. Press **R** to recover immediately or wait 4.5 seconds for an automatic return to shore.

[Watch a drive](screenshots/v008/drive.mp4) · [Night rain](screenshots/v008/rain.jpg) · [Apartment](screenshots/v008/apartment.jpg) · [Graphics settings](screenshots/v008/graphics.jpg) · [How it works and benchmarks](docs/v008.md)

## Living Boston in v007

Run `npm run dev` and open [v007](http://127.0.0.1:3000/v007). Explore the expanded [map](screenshots/v007/map.jpg), drive above and below I‑93, or open **B** for the garage and **C** for the driving cameras. Use **T** to see [Newbury Street in the rain](screenshots/v007/rain.jpg).

While driving, hold **Shift** to use the handbrake, release it to recover grip and press **Space** for a regular stop. [Watch a turn in Beacon Hill](screenshots/v007/handbrake-turn.mp4) or compare the three vehicles in the [driving guide](docs/v007.md#driving-physics).

On foot outside, press **C** to switch views, **X** to swap shoulders and scroll to adjust the [walking camera](screenshots/v007/walking-camera.mp4). When you drive, pedestrians can stumble or fall on contact and [resume walking](screenshots/v007/pedestrian-contact.mp4) once clear.

Open **Graphics** beside the camera or press **Q** to select [Low, Medium or High](docs/v007.md#graphics-quality). Medium is the default. On [High](docs/v007.md#explore-on-high), compare [Back Bay at dusk](screenshots/v007/high-sunset.jpg) with [night traffic in the rain](screenshots/v007/high-night.jpg), or walk to the [corner windows](screenshots/v007/window-corner.jpg) in Daylight Suite. The [apartment windows](docs/v007.md#apartment-windows) show the simulated neighborhood on all three presets.

[Full guide](docs/v007.md) · [Roads and crossings](docs/v007-roads.md) · [Cockpit](screenshots/v007/cockpit.jpg) · [Floor plan](screenshots/v007/floor-plan.jpg) · [Upload editor](screenshots/v007/upload.jpg)

Open [Daylight Suite](http://127.0.0.1:3000/v007?tour=demo-daylight), click the scene to hide the cursor and look around, then walk into the [Gallery](screenshots/v007/gallery-doorway.jpg) with **WASD**. Press **Esc** for [settings](screenshots/v007/pause-menu.jpg) or **L** to use the cursor. Press **P** for the floor plan or **Exit** to [take the elevator](docs/v007.md#walking-and-the-elevator) to the street. For your own home, select **Add home**, choose a building, upload a plan image, place room pins and attach one stitched 360° panorama or selected video frame per room. Confirm the suggested outlines or trace a correction, then enter the full drawing width to calibrate the room sizes. **Map → Homes → Edit rooms** lets you add or replace captures later.

[Compare Flat 1 and Flat 2](screenshots/v007/interiors/apartments.jpg) or [compare the built-in apartments](screenshots/v007/interiors/demos.jpg). [Harbor Point](http://127.0.0.1:3000/v007?tour=demo-harbor) has its own living and dining space, corner windows and a separate bedroom. [Daylight Suite](http://127.0.0.1:3000/v007?tour=demo-daylight) has a furnished sunroom based on its floor drawing. See [how the finishes are chosen](docs/v007.md#interior-finishes).

Watch the [Flat 2 walkthrough](screenshots/v007/flat2-walk.mp4) or [import the studio](samples/v007/flat2/README.md) from its Insta360 X4 clips and estimated floor plan with `ROAM_TEST_UPLOAD=1 npm run test:v007:flat2`.

Try the [Insta360 X4 apartment test](samples/v007/README.md) with the included clips and [estimated layout](screenshots/v007/flat-plan.jpg). With the app running, `ROAM_TEST_UPLOAD=1 npm run test:v007:flat` saves a two-room demo in the local library and prints a link to enter it.

## Boston in v006

From `room-explorer`, run `npm run dev` and open [v006](http://127.0.0.1:3000/v006). For a production build, run `npm run build` followed by `npm start`. Use one launcher at a time. The Boston map and terrain are included.

[Watch the tour](screenshots/v006/tour.mp4) · [Map](screenshots/v006/map.jpg) · [Downhill drive](screenshots/v006/drive.jpg) · [Dorchester Heights](screenshots/v006/dorchester.jpg) · [Boston Common](screenshots/v006/common.jpg) · [Fort Point bridge](screenshots/v006/bridge.jpg) · [Apartment](screenshots/v006/apartment.jpg) · [Phone](screenshots/v006/mobile.jpg)

Drive [I‑93 North](screenshots/v006/interstate.jpg) or follow [Frontage Road along the water](screenshots/v006/frontage-cruise.jpg). Follow the new car down Beacon Street [at 54 km/h](screenshots/v006/cruise.jpg), [check the brake lights](screenshots/v006/brake.jpg) or [sprint down Dorchester Heights](screenshots/v006/sprint.jpg) in third person.

![Facing downhill from Beacon Hill in v006](screenshots/v006/beacon-hill.jpg)

Back Bay and UMass Boston now share one continuous 6.8 km × 6.6 km map. The route between those two stops runs about 6.94 km along the in-game streets. You can make the whole trip without switching areas. The [map and terrain guide](docs/v006-map.md) explains the city data, hills, graphics and coverage limits.

- Start on Beacon Hill. Walk with **WASD**, hold **Shift** to sprint, drag to look around and press **C** to switch cameras. The display shows elevation in metres and the slope in the direction you face.
- Press **V** to drive. Use **W** to accelerate, **S** to reverse, **A/D** to steer and **Space** to brake. Press **V** again to park. You can leave the road on open land. If you park in a travel lane, other drivers [queue behind you](screenshots/v006/parked.jpg). Pedestrians [step aside on the sidewalk](screenshots/v006/sidewalk.jpg) and turn back at cross streets. The car yields to people in its path, including when reversing.
- Press **T** or tap the clock to change the time and weather. Try [dusk](screenshots/v006/dusk.jpg), [rain at night](screenshots/v006/rain.jpg), [snow](screenshots/v006/snow.jpg) or [fog](screenshots/v006/fog.jpg). Turn on **Day cycle** for a full day in 12 minutes of play. The browser saves your choices. Conditions are simulated locally.
- Press **M** for the map. Pick one of 13 stops. Choose **Broadway** to drive across the [regraded bridge](screenshots/v006/broadway.jpg). Try **Dorchester Heights** for a 9% downhill grade, **Mission Hill** for high ground, **Boston Common** for the State House, **Fort Point** for the bridge or **HarborWalk** for the waterfront.
- Select a home on the map. The amber line suggests a route you can drive yourself. **Go to door** takes you to the entrance. Walk forward to open the door and ride the lift, or choose **Fast travel** to go straight inside.
- Use **Add home** to attach a stitched 2:1 panorama to a building. Only buildings with photos have interiors. The five sample homes illustrate the experience and make no claims about rental availability.

Run `npm run test:v006` with the app running for the desktop and phone browser checks. Run `npm run walkthrough:v006` to also record the tour with FFmpeg.

### Proposed Insta360 video walkthroughs

The [Insta360 video proposal](docs/insta360-video.md) covers how to record a room, combine detections from different viewpoints and compare the result with a single panorama. v007 can reconstruct a selected video frame. Combining multiple camera views remains experimental.

## Boston in v005

From `room-explorer`, run `npm run dev` and open [v005](http://127.0.0.1:3000/v005). For the production version run `npm run build` and then `npm start`. Use one launcher at a time. Each starts the web app and Python service together.

[Watch the walkthrough](screenshots/v005/walkthrough.mp4) · [Street map](screenshots/v005/map.jpg) · [Driving](screenshots/v005/drive.jpg) · [Off road](screenshots/v005/offroad.jpg) · [Parked on the Mall](screenshots/v005/parked.jpg) · [Apartment](screenshots/v005/apartment.jpg) · [Phone](screenshots/v005/mobile.jpg)

![Looking down Exeter Street with the third-person camera](screenshots/v005/street.jpg)

- Walk with **WASD**, drag to look around and hold **Shift** to sprint. Switch between first and third person with **C** or the camera button. The [animated walker](public/v005/walker/README.md) appears outdoors. Interiors use first person.
- Press **V** or use **Drive** to take the car. **W/S** control acceleration and reverse, **A/D** steer and **Space** brakes. Use **V** again to park and step out. Near a curb or where the car won't fit, the car starts in a nearby lane. On clear open ground it can start at your feet.
- Open **Map** with **M**, tap the green strip along Commonwealth Avenue and choose **Explore here**. Try walking, driving across the grass, parking and getting back in. You can also cross curbs and explore alleys and courtyards. Buildings, street furniture and vehicles still have physical boundaries. Clicking the ground on foot searches for a local path around obstacles. Use manual controls for longer detours.
- Use **Map** to choose a home. **Fast travel** on the map enters the chosen room directly. The same button on the street card or **F** enters the current destination. **Exit** brings you back through the building to its front door. **Walk** and **Drive there** on the map offer guided routes along the streets and through the doors and lift. Take over with **WASD** at any time outdoors.
- **Add home** lets you select a building or search by address and attach a stitched 2:1 panorama. The four sample homes are illustrative. Only pins with photo data have interiors. The `/service/v005/homes` API uses the same local library and upload fields as v004. All original selectable addresses are still available.

The [Boston GIS extract](docs/v005-map.md) covers 2.01 km by 0.87 km, about 4.5 times the v004 area. It provides 2,452 rendered building outlines and 1,861 potential entrances. The browser renders the scene in real time with simulated traffic, straightened streets, procedural facades and generated blocks outside the survey. Run `npm run prepare:v005` to refresh the saved map data, then review saved addresses before rebuilding.

### UMass Boston and Columbia Point

Open [UMass Boston](http://127.0.0.1:3000/v005/umass) directly, or press **M** and use the **Back Bay** and **UMass Boston** links above the map. The two areas load separately. Switching areas starts you on foot at the new location. The streets between the two extracts are outside the simulation.

[Campus tour](screenshots/v005/umass/tour.mp4) · [Campus map](screenshots/v005/umass/map.jpg) · [HarborWalk](screenshots/v005/umass/harborwalk.jpg) · [University Drive](screenshots/v005/umass/university-drive.jpg) · [JFK Library](screenshots/v005/umass/jfk-library.jpg) · [Mobile](screenshots/v005/umass/mobile.jpg)

![The third-person view facing the Campus Center](screenshots/v005/umass/campus-center.jpg)

The six lettered stops take you to the Campus Center, JFK Library, HarborWalk, University Drive, the campus quad or Harbor Point. Tap elsewhere on land and choose **Explore here**. Use **V** to drive or park. Traffic follows the curved University Drive loop. Manual driving works on open ground and stops at walls and the shoreline. The campus uses **Go to door** for direct travel to an entrance. Walk forward into the door or use **Fast travel** to go inside immediately.

**Harbor Point demo** in v005 and v006 reuses the Daylight Suite panorama to demonstrate a third-floor apartment. It is an example, with no claim about the building's interior or rental availability. Use **Add home** on the campus map to attach your own stitched 360° photo. The app filters the shared local library by the selected area's building IDs.

See [campus map sources and approximations](docs/v005-campus.md). Run `npm run prepare:umass` to refresh the extract, `npm run test:umass` to exercise the area switch, touch controls, driving and apartment access in Chrome, and `npm run walkthrough:umass` to record a tour with FFmpeg.

## Back Bay homes in v004

Run `npm run dev` from `room-explorer`, then open [v004](http://127.0.0.1:3000/v004). For the production build use `npm run build` followed by `npm start`. Each launcher runs both local services. Only one launcher can use the default ports at a time.

[Watch the entrance and elevator ride](screenshots/v004/entrance.mp4) · [Full drive and tour](screenshots/v004/walkthrough.mp4) · [Driving through a crash](screenshots/v004/impact.mp4) · [Map](screenshots/v004/map.jpg) · [Driving](screenshots/v004/drive.jpg) · [Free driving](screenshots/v004/free-drive.jpg) · [Front doors](screenshots/v004/front-door.jpg) · [Apartment door](screenshots/v004/apartment-door.jpg) · [Object review](screenshots/v004/objects.jpg) · [Apartment](screenshots/v004/loft.jpg) · [House](screenshots/v004/house.jpg) · [Phone](screenshots/v004/mobile.jpg)

![The starting corner of Newbury and Exeter streets](screenshots/v004/street.jpg)

1. Open **Map** with M. Pick **Newbury Loft** and press **Drive there**. The car parks near the entrance and you walk to the door. The speed button cycles through 1×, 2× and 4×. Use WASD to take over along the route.
2. The front doors slide open. You walk into the lobby, ride the elevator to floor 3 and pass through the apartment doors into the furnished room. Choose **Skip ride** to go straight to the room. Use WASD to explore and drag to look around. **Exit** takes the elevator back down to the street.
3. Select **Garden House** on the map to try a longer trip. The [ground-floor doors](screenshots/v004/house-door.jpg) open straight into the room. Switch between the walkable **3D room** and a fixed-position **360° photo**. Daylight Suite also has a full panorama. The loft and studio use cropped source photos.

| Action | Control |
| --- | --- |
| Choose a destination | M opens the map. Click a pin or listing and choose **Walk**, **Drive there** or **Set destination**. The arrows on the street card cycle through homes. |
| Walk or sprint | WASD or the joystick moves you. Drag to look, click the ground to walk, or hold Shift to sprint. |
| Drive manually | V puts you in the car on the nearest street. W accelerates, S reverses, A and D steer, and Space brakes. V parks and steps onto the sidewalk. |
| Go inside on foot | Walk toward a front door using W or the joystick, or tap the door in the scene. Passing the building sideways keeps you outside. When multiple homes share a door, select a unit on the map first. |
| Follow the route | E starts or stops guidance, enters a nearby home, skips a ride or exits the current home. The suggested trip uses the car for destinations over 110 metres away. |
| Review a room | Press O or tap **Objects**. Compare a detection with the source photo, choose **Locate in room** or use the eye icon to hide or restore it. |
| Reset the view | H hides or restores the interface. R returns to the starting intersection. |

Drive either way on any street in manual mode. Guided trips use the mapped street directions. Neither mode stops at red or amber lights. Other cars follow the signals and yield as you approach an intersection. Guidance still brakes for obstacles.

In manual mode, keep holding W or push the joystick forward after hitting a car. The impact can push the other vehicle along its lane if there’s room. Your car slides around the bumper and briefly straightens as the tyres regain grip. You can steer away, brake with Space or reverse with S. Curbs remain solid and can cause a rebound. Tap the speaker next to the speedometer to enable engine and impact sounds. Reduced motion limits the camera shake. The simulation uses simple vehicle shapes and leaves out body damage and pedestrian impacts.

The doorway shows the next 3D space from the approaching camera’s viewpoint. A short guided sequence carries you over the threshold, through the elevator if needed and into the room. The opening and camera motion use one timeline so the lift and its floor indicator stay aligned. The lobby and hallway are simulated, and the apartment opens onto the reconstructed space from the uploaded photo.

In v004, the browser remembers hidden objects separately for each home and reconstruction version. Hiding a table also removes its decorations and frees the floor. Restoring a decoration brings back its supporting surface. Restoring a solid object where you stand returns you to the room entrance.

### Add an apartment or house

Open **Add home** and choose a building outline or search its address. Only footprints with a clear sidewalk approach are selectable. Select **Apartment** and a floor from 1 to 40, or **House** for a street-level entrance. Enter a name, choose a stitched 2:1 Insta360 export and press **Add to map**. Use JPEG, PNG or WebP up to 25 MB and 80 megapixels. Each side must be at least 256 pixels. For a local example, try `samples/originals/villa.jpg`.

[Upload form](screenshots/v004/upload.jpg) · [Saved pin after reloading](screenshots/v004/saved.jpg) · [Uploaded panorama](screenshots/v004/uploaded-photo.jpg)

The Python service uses the [v001 reconstruction pipeline](#how-v001-builds-a-room) to estimate one walkable room per image. The first upload can download model weights. Several units can share a building entrance. The app stores listings in `backend/v004_store` and processed photos and room plans in `backend/v001_store`. Setting `ROAM_UPLOAD_DIR` moves these to its `v004` and `v001` subdirectories. The library belongs to the local server and persists across restarts. There are no public listings, accounts or ownership checks.

`GET /service/v004/homes` returns local additions. `POST /service/v004/homes` takes multipart fields `file`, `buildingId`, `title`, `kind` (`apartment` or `house`) and `floor`. Use the footprint ID shown in address search. A repeated submission of the same image with the same details returns the existing pin. To refresh a room processed before this detector update, submit the original photo again with the same listing details. All pins that share the image will use the refreshed layout after reloading.

The [Boston map](docs/v004-map.md) comes from a local snapshot of two City of Boston APIs. Run `npm run prepare:v004` to refresh it, check saved building IDs and rebuild for production. The browser needs no map key. The street layout straightens five north–south and five east–west road axes. The map also shows smaller alleys. Surrounding blocks are generated as you travel. Facades, traffic, entrances and interiors are illustrative. Demo addresses do not establish the locations of the source photographs or rental availability.

## Free roam in v003

Run `npm run dev` from `room-explorer` and open [v003](http://127.0.0.1:3000/v003). From the starting corner, look down Exeter Street and run past the entrance to 28 Exeter. Cross Boylston and keep going to see new blocks appear on the map. Press **G** on foot to find your way back and ride up to the apartment.

[Watch the walkthrough](screenshots/v003/walkthrough.mp4) · [Street without controls](screenshots/v003/outdoors.jpg) · [Next block](screenshots/v003/next-block.jpg) · [Map](screenshots/v003/expanded-map.jpg) · [Driving](screenshots/v003/drive.jpg) · [Apartment](screenshots/v003/apartment.jpg)

![View of 28 Exeter from the starting corner](screenshots/v003/street.jpg)

| Action | Control |
| --- | --- |
| Walk and look | Use WASD or the touch joystick. Drag to look around. Click or tap a destination to walk there. You can cross streets anywhere. |
| Sprint | Hold either Shift key while moving or choose **Sprint** on the toolbar. Choose **Walk** to switch back. Manual walking speed is 2.55 m/s and sprinting speed is 6.5 m/s. |
| Explore | M opens the map. V switches between walking and driving outdoors. H or the eye icon hides and restores the controls. R resets your position. |
| Visit the apartment | G starts or stops the guided trip. E advances one stage. Press G inside the apartment for the return trip. |

The layout starts with six straightened streets from the Back Bay extract used by v002. The map marks the area beyond the central blocks as **Generated blocks**. Those streets follow a simulated grid and can repeat. Only 28 Exeter has a playable interior. Buildings, street fixtures, vehicles and furniture still have collision boundaries.

`lib/v003/district.ts` assigns each intersection an integer grid address. The renderer builds nearby blocks as you travel and releases distant detail. Returning to an address restores the same layout. Traffic and navigation follow the player, so walking and driving can continue past the original map boundary without downloading new data. The scenery uses [locally stored sky, reflection and surface textures](public/v003/SOURCES.md), shadows that follow the camera and shading where surfaces meet.

## Boston in v002

Run `npm run dev` from `room-explorer` and open [Back Bay](http://127.0.0.1:3000/v002). Choose **Guided tour** or press **G**. The walk starts at Newbury and Exeter, follows the crosswalks, enters the lobby, rides to floor 7 and ends inside the furnished room. Expect about a minute, depending on the lights. Press **G** again inside the apartment to take the elevator back down.

[Watch the round trip](screenshots/v002/walkthrough.mp4) · [Neighborhood map](screenshots/v002/map.jpg) · [Lobby](screenshots/v002/lobby.jpg) · [Elevator](screenshots/v002/elevator.jpg) · [Apartment](screenshots/v002/apartment.jpg) · [View from the window](screenshots/v002/window.jpg) · [Driving](screenshots/v002/drive.jpg)

![Looking across the intersection at 28 Exeter](screenshots/v002/street.jpg)

| Action | Control |
| --- | --- |
| Explore independently | Walk with WASD or the touch joystick. Drag to look, click or tap the floor to walk. Manual movement stops guidance. |
| Visit one stage at a time | Press E or tap the action above the toolbar. In the elevator, E starts the ride. |
| Find a destination | Press M or tap the minimap. Switch to Street view or Floor plan and select a walking destination. The larger neighborhood map shows the playable area with a dashed line. |
| Drive and park | Press V outdoors. Use W and S to accelerate and reverse, A and D to steer and Space to brake. Press V again to park and resume walking on the sidewalk. |
| Inspect the rental | Select 28 Exeter on the map, click the entrance marker or click the location name in the lower left. The panel links to the property's availability page. |
| Sound and reset | The speaker enables simulated street, motor and elevator sounds. R returns to the starting sidewalk. |

The demo covers one intersection with about 65 metres of travel along each arm. The street map comes from the [City of Boston street centerlines](https://gisportal.boston.gov/arcgis/rest/services/Infrastructure/OpenData/MapServer/8). The route uses the bundled `lib/v002/back-bay.json` and needs no map key. To refresh it from the city service, run `.venv/bin/python scripts/back_bay.py` before building. The 3D streets and buildings are modeled for this scene. The traffic runs locally at a fixed 60 simulation steps per second. Cars queue at signals and yield to the player. Pedestrians follow sidewalk routes.

[28 Exeter at Newbury](https://www.28exeterboston.com/) is a real rental property. Its exterior, lobby, elevator and apartment 701 in this demo are illustrative. The seventh-floor furniture comes from the Daylight Suite panorama processed by v001. The window looks out onto the simulated street. The demo makes no claim about the building's actual floor plans, views or vacancies. [Check current availability with the property](https://www.28exeterboston.com/apartments/ma/boston/floor-plans).

## Object-based reconstruction in v001

Open [the v001 viewer](http://127.0.0.1:3000/v001) after starting the same server. [The original MVP](http://127.0.0.1:3000/) is still available at the root. Click the Roam logo in v001 to return to it.

[Watch a walkthrough](screenshots/v001/walkthrough.mp4) · [Inspect the masks](screenshots/v001/detections.jpg) · [See the floor plan](screenshots/v001/floor-plan.jpg) · [Download the Garden Villa GLB](artifacts/v001/garden-villa.glb)

![The curved sofa and coffee table modeled separately in Garden Villa](screenshots/v001/villa.jpg)

1. Open **Objects** with **O**. Click a mask or list entry to compare the source region, estimated size and footprint. The score comes from the named model. The models score different things, so compare scores only within one model.
2. Choose **Locate in room** to face the object. Use the eye button to hide or restore a mistaken detection. Hiding an object also removes its collision area. Changes last until you change rooms or reload. Restoring an object where you stand returns you to the starting position.
3. Press **M** and click the narrow strip behind Garden Villa’s curved sofa. The viewer plans a route around the furniture. Drag to look independently, or press Space to stop. Use **WASD** or the touch joystick for manual movement, **V** for the car and **R** to reset. Driving works in every v001 room.
4. Use the download button to export the current visible room as a GLB, including furniture and materials. The camera, car, selection outline and navigation overlays stay in the viewer. The GLB can include the full photo as a texture for window views. Treat exported models like their source photos.

### How v001 builds a room

The six examples use the original JPEGs in `samples/originals`. The precomputed gallery in `public/rebuilt` opens without running inference. The **Import** button in v001 takes the same formats as the MVP. Each photo produces an independent room. Imported rooms are kept separately in `backend/v001_store`, or the `v001` subdirectory of `ROAM_UPLOAD_DIR` when set.

- Python runs [YOLO11m-seg](https://huggingface.co/mobilint/YOLO11m-seg/tree/957a808ae1b98229ea90a2bdc8c3eefa4a057062) for furniture masks, [SegFormer B2](https://huggingface.co/Xenova/segformer-b2-finetuned-ade-512-512/tree/df795789e70f4089c8658907679c6fd2367c89a5) for room surfaces and missing objects, and Depth Anything V2 Small for relative distance. It analyzes overlapping views of panoramas and maps masks back to the source. Weights are pinned and verified on download. The first v001 import or gallery rebuild can download about 404 MB in addition to the depth model. Photos stay on the local service. Check the model terms before redistributing the application or its weights, particularly the Ultralytics AGPL-3.0 terms.
- A full-image [Grounding DINO Tiny](https://huggingface.co/onnx-community/grounding-dino-tiny-ONNX/tree/ff690b0a8050566c290287545bd059350f3e9096/onnx) pass looks for lights, paintings, mirrors, counters and consoles. Its quantized checkpoint accounts for 204 MB of that download. If the download is unavailable, the service can still use the other models. Restart the service and reimport the photo when connected to retry.
- `backend/v001/fusion.py` compares overlapping detections, depth and surface labels. It filters likely furniture behind windows, distinguishes framed art from screens, and matches objects to supporting surfaces. Wall fixtures, [hanging lights](screenshots/v004/pendant.jpg) and tabletop items do not create new obstacles on the floor.
- `backend/v001/layout.py` uses image rays, floor contact, wall depth, estimated eye height and typical object sizes to fit a rectangular room and place nonoverlapping furnishings. Windows use regions from the source. A wraparound sofa uses a curved footprint. Small items like a laptop can share a desk's footprint.
- React Three Fiber builds the geometry from the plan and sampled colors. Upholstery, materials, shadows and tabletop accessories are procedural. The viewer uses a 22 cm walking radius, a 31.5 cm driving radius and a 7 cm grid for connected floor area and pathfinding. Fine collisions use the furniture outlines. The compact map reports estimated walkable floor, even in driving mode.
- The floor plan compares v001 to the MVP’s original capture boundary using each viewer's own walking clearance. The square samples use the MVP's original crop for this comparison. The tests also check both layouts using the same 22 cm radius. These numbers describe the virtual rooms. They cannot establish the physical area of the photographed spaces.

One image cannot establish the shape of hidden walls or recover precise object backs. Glass and partial photos can produce misplaced or missing furniture. The reconstruction infers unseen space and can include details absent from the source. Use it for exploration, not measurement.

Run `npm run prepare:v001` to regenerate the gallery after changing the Python models or layout rules. Rebuild Next.js afterward for production. The API accepts a multipart `file` at `POST /service/v001` through Next.js. `GET /service/v001` lists completed imports.

## Original MVP

The controls and reconstruction details below describe the original viewer at `/`.

| Action | Control |
| --- | --- |
| Walk | WASD to move, left/right arrows to turn, click a point or tap the floor to approach it |
| Look and zoom | Drag with a mouse or finger, or use IJKL to look. Scroll to zoom |
| Drive | Choose Drive or press V. W and S accelerate and reverse, A and D steer, Space brakes |
| Move on touchscreens | Use the lower-left joystick while dragging elsewhere to look |
| Inspect a space | Open the layers button or the source label. Switch between the original and extended views, show the wireframe or download the current GLB |
| Reset, map, snapshot | R returns to the start, M shows the travel area, C saves the rendered image without controls |
| Help | Press ? to see controls, Esc to close panels |

The map outlines the estimated safe travel area around the capture point. The compass uses image-relative north. Directional movement and the chase camera are limited by that outline. Each space has its own origin.

## What is real in the demo?

All six supplied JPEGs are copied byte for byte into `samples/originals`. The two 2:1 living-room images open as **360° panoramas**. Their original pixels supply the textures, with no generated extensions. Garden Villa is the starting space. The source images have mismatched details near the left and right edges and poles. Even though geometry closes around the viewer, some seams are visible.

| Supplied file | Space | Model | Coverage |
| --- | --- | --- | --- |
| shot-panoramic-composition-living-room (1).jpg | Garden Villa | [Room](public/scenes/villa.glb) | 5158 × 2579 panorama |
| shot-panoramic-composition-living-room.jpg | Daylight Suite | [Room](public/scenes/daylight.glb) | 6144 × 3072 panorama |
| logo_make_11_06_2023_308.jpg | Azure Loft | [View](public/scenes/loft.glb) | 4944 × 2160 wide crop |

Azure Loft uses the JPEG export in the supplied subfolder. Its 155° horizontal field of view is an estimate. The three square images below are 640 × 640. Their **Original view** uses only the supplied photo with an assumed 100° field of view. In partial views, the grid beyond the image indicates missing data. You can move a short distance on foot.

For the three squares, the **AI extended** demo opens first. Each has a separately generated 2:1 panorama in `samples/surrounds` based on the corresponding photo. This texture includes imagined surroundings and can change details even in the forward view. Original photo depth contributes where corresponding surfaces agree. The generated images and hand-marked floor junctions are specific to the demos. User imports receive no generative image processing.

| Supplied file | Scene | Original model | Extended model |
| --- | --- | --- | --- |
| 01-cover.jpg | Gallery Lounge | [Capture](public/scenes/lounge-capture.glb) | [Room](public/scenes/lounge.glb) |
| 01-cover (1).jpg | Skyline Studio | [Capture](public/scenes/studio-capture.glb) | [Room](public/scenes/studio.glb) |
| something.jpg | Brick Passage | [Capture](public/scenes/passage-capture.glb) | [Room](public/scenes/passage.glb) |

Each GLB contains a single surface with a projected JPEG and an unlit glTF material. Objects seen in the image are relief on the surface. They have no independently recovered backs. Dimensions, camera calibration and collisions are estimates. Near furniture, glass, panorama seams and viewpoints far from the capture position can show stretching or flattened detail. These models are unsuitable for measurement.

## Use an Insta360 capture

1. Export a level, stitched equirectangular panorama from the camera software. For best results keep the camera close to 1.5 m high, the space well lit and the floor visible. The viewer accepts JPEG, PNG and WebP up to 25 MiB and 80 megapixels, with a minimum of 256 pixels per side. Raw dual-lens files and video require stitching and still export first.
2. Choose **Import** and drop the file. A 2:1 photo gets full look-around and driving. Square photos and wide crops with ratios from 2.1:1 to 3:1 get partial-view navigation. An imported panorama uses your own full texture, downsampled to at most 4096 × 2048.
3. Reopen the room from the name dropdown. The service retains the textured GLB, a thumbnail and metadata locally in `backend/uploads/<id>`. To remove an import, stop the server, remove that import's directory and restart. Set `ROAM_UPLOAD_DIR` to choose another local store.

Multiple photos are kept as independent spaces. The viewer does not align separate shots into one map. To collect footage for a future comparison, follow the [walkthrough recording guide](docs/insta360-video.md#record-a-test-room).

## Pipeline

- `backend/depth.py` samples six overlapping perspective views for a panorama, runs the [quantized Depth Anything V2 Small checkpoint](https://huggingface.co/onnx-community/depth-anything-v2-small/tree/4472b7362082ad9968fee890ca0f1e5aca36b93d), normalizes inverse depth using a floor prior, then blends estimates in spherical coordinates. A wide crop uses four views. A square view uses one inference.
- `backend/model.py` stabilizes vertical surfaces, projects rays in metres, closes the panorama seam, computes a conservative travel boundary and writes self-contained binary glTF. `backend/build.py` also registers the three reference depths to demo landmarks. Run `npm run prepare:scenes` to rebuild the catalogue before rebuilding Next.js.
- `backend/api.py` receives multipart uploads at `POST /scenes` with a `file` field. `GET /scenes` lists imports. The Next.js server proxies `/service/*` to port 8156. The service serializes inference and reuses completed uploads by content hash. It is intended for local single-user operation.
- `components/World.tsx` loads the GLBs and updates the camera and car. `lib/navigation.ts` advances Rapier collisions and steering at 60 Hz, with four catch-up steps at most. The same footprint drives the minimap, collision walls, click navigation and camera clearance. `components/Car.tsx` builds the vehicle procedurally.
- Next.js replaces Vite as the application server. Vite still runs TypeScript logic tests. The runtime uses the same Three.js, Rapier, Space Grotesk and JetBrains Mono versions as Zemanister. TypeScript 5.9 is used with Next 15. Zemanister is independent and has no runtime or build dependency on this project.

## Verification

```sh
npm run typecheck
npm run build
npm test
npm start
```

Run the build and full suite with both ports available. The browser suite starts a temporary server when needed and tests a real panorama upload in isolated storage. If a viewer is already running, the browser suite uses it and skips the upload that would leave test data in its library. The Python tests always exercise uploads and all six samples. Google Chrome is used by default. Set `CHROME_BIN` to a Chromium executable or `ROAM_URL` to a running app.

The Python tests cover real inference, corrupt checkpoints, known analytic geometry, GLB data and materials, floor bounds, JPEG fidelity, panorama wrapping, upload validation and deduplication. The Vite and Node tests check movement, braking and collision constraints. The Playwright suite checks desktop and emulated mobile controls, scene changes, camera movement, map pause, downloads and the original captures. It writes 16 MVP screenshots to `screenshots/`. The v001 checks capture 15 more in `screenshots/v001/`, walk behind the sofa, hide and restore a detection, inspect the exported GLB and exercise local imports. Run `npm run test:v001` for just the v001 browser checks.

Run `npm run test:v002` for the Boston browser checks alone. They cover touch input, map navigation, the round trip through the elevator, driving and parking. They save screenshots to `screenshots/v002/`. The logic suite also checks manual entry, signal timing, traffic queues, pedestrian clearance and navigation around the reconstructed furniture.

Run `npm run test:v003` for the free roam browser checks. They repeat the apartment tour and driving checks, use the touch sprint control, measure the change in speed with Shift and cross into a generated block. Screenshots go to `screenshots/v003/`. The logic tests also travel in all four directions, check that layouts are repeatable and route back to 28 Exeter.

With the app running and FFmpeg installed, run `npm run test:crash` to drive into a parked car in Chrome, keep accelerating for another 30 metres before braking, and record the result with game audio in `screenshots/v004/impact.mp4`.

Run `npm run test:v004` to check mobile controls, manual driving, guided trips between homes, automatic entry on desktop and mobile, elevator travel in both directions, object review and the panorama viewer. For a longer simulation that checks speed changes, turns and vehicle clearance all the way to every mapped entrance, run `ROAM_DRIVE_ALL=1 node --test tests/v004-driving.test.mjs`. With both ports free the suite also imports a panorama, reloads the map and enters the new house. Screenshots go to `screenshots/v004/`.

Run `npm run test:v005` to test walking, sprinting, both camera views, picking a new starting point on the map, driving on grass, parking, fast travel, the return to the front door and touch controls in Chrome. With both ports free, it also imports a sample panorama in temporary storage, reloads the new listing on Massachusetts Avenue, opens the [uploaded photo](screenshots/v005/uploaded-photo.jpg) and exits at its street address. Screenshots go to `screenshots/v005/`. Run `node --test tests/v005-*.test.mjs` for the map, collision, movement and route checks.

To re-record the walkthroughs, leave the app running, install FFmpeg on PATH and run the following in another terminal.

```sh
PLAYWRIGHT_BROWSERS_PATH=./node_modules/.playwright node_modules/.bin/playwright-core install ffmpeg
npm run walkthrough
npm run walkthrough:v001
npm run walkthrough:v002
npm run walkthrough:v003
npm run walkthrough:v004
npm run walkthrough:v005
```
