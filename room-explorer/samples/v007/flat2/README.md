# Flat 2 · Studio apartment

[Floor plan](flat2.png) · [Living area](living.mp4) · [Kitchen](kitchen.mp4) · [Frame coordinates](positions.json)

Both clips and the floor plan come from one Insta360 X4 recording. Look for the bed and workstation beside the windows, then compare the range, cabinets and refrigerator from the other side of the studio. The Boston street address is illustrative. New imports use [floor 7 at 631 Commonwealth Ave](../../../screenshots/v007/interiors/flat2-commonwealth.jpg). If this sample already exists at 28 Exeter St, the import reuses its original location and link.

## Try the walkthrough

[Walkthrough video](../../../screenshots/v007/flat2-walk.mp4) · [Saved floor plan](../../../screenshots/v007/flat2-plan.jpg) · [Camera and model comparison](../../../screenshots/v007/flat2-comparison.jpg) · [Living area](../../../screenshots/v007/flat2-living-3d.jpg) · [Kitchen](../../../screenshots/v007/flat2-kitchen-3d.jpg)

With Roam running and Chrome installed, run this command from `room-explorer` in a second terminal.

```sh
ROAM_TEST_UPLOAD=1 npm run test:v007:flat2
```

Open the printed link or choose **Map → Homes → Insta360 X4 · Flat 2 → Fast travel**. Click the scene to capture the mouse. Walk with **WASD**, or aim the dot at the connecting door and click. Press **Esc** for settings or **L** for the cursor. Use **P** for the floor plan and **360° photo** to check the estimate against the source frame. The test also saves screenshots and a [report with the selected frames, camera pins and detector labels](../../../screenshots/v007/flat2.json).

In the comparison, the left column shows the source frame. The right shows the walkable estimate. In the living area, the detector labeled the monitor as a TV. The renderer uses the nearby chair to infer a workstation. In the kitchen, it classified an object as a sofa and found two cabinets. The compact layout uses light cabinet fronts, a microwave above the range, and a sink to the right. Their positions and sizes are estimates. [Compare the two apartments](../../../screenshots/v007/interiors/apartments.jpg).

## Import into Roam

In **Add home**, select a building, upload `flat2.png` and enter **11 m** for the entire drawing width. This is an assumed scale. Select the large area on the right first. Add the kitchen on the left and connect it to the living area. The test frames below are available in Chrome's local frame picker.

| Zone | Video | Time | Source frame | Pin from top left | Room orientation |
| --- | --- | --- | --- | --- | --- |
| Living area | `living.mp4` | 2.55 s | 2240 | 48.46% across, 43.43% down | 90° |
| Kitchen | `kitchen.mp4` | 2.20 s | 2288 | 28.43% across, 53.25% down | 270° |

The pale dots show the registered scene points projected from above. I traced the solid outline from these points and interpreted gaps near the windows and entrance. The dashed boundary divides two views of the same open space. Roam generates a connecting door between the resulting room models. Each model uses one selected panorama. Check for furniture appearing twice, especially near the divider.

## Reproduce the samples

The [Flat 2 archive](https://huggingface.co/datasets/xieyizheng/switchsplat/resolve/main/fisheye/flat2.zip) is about 9.4 GB. The included samples work without downloading it. To rebuild them, point the [preparation script](../../../scripts/v007_flat2.py) at `switchsplat_fisheye/flat2` in the extracted archive. Run this from `room-explorer` with the Python environment, Node dependencies and FFmpeg with libx264 available.

```sh
.venv/bin/python scripts/v007_flat2.py /path/to/switchsplat_fisheye/flat2 samples/v007/flat2
```

Only `sparse/0/{cameras,images,points3D}.bin` and the following paired frames and operator masks are required. The living clip uses frames 2230–2253 and the kitchen clip uses frames 2280–2295 from both `images_2/camera{1,2}` and `masks_2/masks-20_2/camera{1,2}`. The script levels camera rays using the dominant planes in the point cloud, applies the per-frame lens poses, blends the fisheye views and fills masked pixels. The silent 2560 × 1280 MP4s preserve the release's four frames per second. Blurred regions are estimated pixels and may affect object detection.

The script also projects each first-lens camera center into the same drawing coordinates. The output JSON maps each source frame to a normalized horizontal and vertical position. An arbitrary uploaded video would need its own registration. Pass `--plan-only` to regenerate the drawing and pins from the sparse model.

## Attribution

These clips, coordinates, diagram and related screenshots adapt Flat 2 from [SwitchSplat](https://huggingface.co/datasets/xieyizheng/switchsplat) by Yizheng Xie, Yalda Foroutan, George Shramko, Daniel Rebain, Shrisudhan Govindarajan and Andrea Tagliasacchi, SIGGRAPH Asia 2026. The source and these adaptations are available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
