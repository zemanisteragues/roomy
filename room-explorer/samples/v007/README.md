# Replaying Flat 1 in Roam

[Floor plan](../../screenshots/v007/flat-plan.jpg) · [Kitchen photo](../../screenshots/v007/flat-kitchen-360.jpg) · [Kitchen model](../../screenshots/v007/flat-kitchen-3d.jpg) · [Living area photo](../../screenshots/v007/flat-living-360.jpg) · [Living area model](../../screenshots/v007/flat-living-3d.jpg)

This test pairs two short excerpts of the same apartment with an approximate layout derived from the capture. The address on the Boston map is an example. The original property has no connection to that address.

## Try it locally

Start the [v007 app](../../docs/v007.md) with `npm run dev` from `room-explorer`. Run the following in a second terminal in the same directory with Chrome installed.

```sh
ROAM_TEST_UPLOAD=1 npm run test:v007:flat
```

The browser imports the drawing, samples both videos, moves the pins to the projected camera positions and submits one selected panorama per zone for local inference. This saves **Insta360 X4 · Flat 1** to the running server's library. Open the URL printed by the test or navigate to **Map → Homes → Insta360 X4 · Flat 1 → Fast travel**. The link works on a server with the same saved home. Use **WASD** to walk through the connecting door. Click the scene for continuous mouse look, press **Esc** for settings or **L** for the cursor. On touchscreens, drag to look around. Press **P** to select a pin, or use **E** to call the elevator in the hall. Toggle **360° photo** to inspect the camera view.

The test checks both door approaches with the generated collision plans, reopens the home in Chrome and verifies walking from each spawn. It then clicks the [living-room doorway](../../screenshots/v007/flat-door.jpg), uses **E** to walk back and clicks the [exit door](../../screenshots/v007/flat-exit-door.jpg) to return to the elevator. Screenshots and a report with the selected frame numbers, camera coordinates and labels go into `.cache/v007/flat-test`. Set `ROAM_SHOTS` to choose another folder. Running `npm run test:v007:flat` alone sends only the drawing to the local service, then checks video decoding and pin placement without saving a home. To keep a separate library, set `ROAM_UPLOAD_DIR="$PWD/.cache/v007/test-library"` when starting the server.

## What to compare

* **Plan.** The [diagram](flat1.png) shows a top-down projection of registered 3D points. The outer edges and entry were traced by inspection. A dashed line separates the kitchen and living camera zones in one open room. The editor finds three areas in the diagram. Only the kitchen and living area have attached captures. The full sheet width of 11.5 m is an assumption for testing size calibration.
* **Kitchen.** At 1.75 seconds (source frame 531), inspect the dining table, chairs, sideboard and fitted counter. The model finds the table and seating but misses the counter. The renderer illustrates a recessed kitchen alongside a detected cabinet. The counter, appliances and upper cabinets are estimates. The sofa visible beyond the dining area also appears here in 3D.
* **Living area.** At 1.70 seconds (frame 1281), turn right to see the sofa, coffee table and window. Part of the panorama is blurred by the camera-holder mask. Check for repeated furniture from the kitchen. **Objects** lets you hide a mistake in this browser.
* **Placement.** The test uses the first lens's estimated COLMAP camera center for each frame from [positions.json](positions.json), normalized to the diagram. This step uses data supplied with the recording. An arbitrary MP4 has no such registration. Each room uses one frame, rectangular bounds and a generated connecting door. Furniture and player positions inside the room still come from single-view inference.

To repeat the separate five-area drawing test with the local `room-planning-software.png`, run `ROAM_PLAN=../room-planning-software.png ROAM_TEST_UPLOAD=1 npm run test:v007:flat`. This creates **Insta360 X4 · Drawing test** using a provisional 14 m full-sheet width and the living clip from this other property as a placeholder. The exercise checks detection, scaling and placement only.

## Source and adaptations

Yizheng Xie, Yalda Foroutan, George Shramko, Daniel Rebain, Shrisudhan Govindarajan and Andrea Tagliasacchi, [SwitchSplat](https://huggingface.co/datasets/xieyizheng/switchsplat), SIGGRAPH Asia 2026. The Flat 1 data is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The two clips, diagram, camera coordinates and related screenshots are adaptations.

The [fisheye archive](https://huggingface.co/datasets/xieyizheng/switchsplat/resolve/main/fisheye/flat1.zip) provides paired Insta360 X4 video frames at 4 fps, lens calibration, poses, sparse points and FullCircle operator masks. [kitchen.mp4](kitchen.mp4) covers frames 524–563 and [living.mp4](living.mp4) covers 1275–1290. The stitching script orients the views consistently, blends both lenses, obscures the camera holder with soft inpainting and exports silent 2560 × 1280 H.264. Seams, motion blur and estimated pixels can affect detection.

To reproduce the samples from the extracted archive, supply the scene directory containing `sparse/0`, `images_2` and `masks_2`. Use the project's Python environment, Node dependencies and FFmpeg with libx264.

```sh
.venv/bin/python scripts/v007_stitch.py /path/to/flat1 samples/v007/kitchen.mp4
.venv/bin/python scripts/v007_stitch.py /path/to/flat1 samples/v007/living.mp4 --first 1275 --last 1290
.venv/bin/python scripts/v007_survey.py /path/to/flat1 samples/v007
```
