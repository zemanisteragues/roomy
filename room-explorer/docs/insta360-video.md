# Proposed Insta360 room walkthroughs

**Available in [v007](v007.md)** — select a stitched video, review sharp frames locally and reconstruct one frame per floor-plan pin. The [Flat 1 test](../samples/v007/README.md) uses two clips and a layout estimated from the same capture. It checks video decoding, pin placement and walking between rooms. Combining observations of the same furniture across views remains a proposal.

The goal is to let property owners choose between a single 360° photo and a recorded walkthrough. Today, **Add home** in [v005](../README.md#boston-in-v005) and [v006](../README.md#boston-in-v006) accepts a stitched 2:1 JPEG, PNG or WebP photo. If you already have video, export one sharp panoramic still to use now.

A panorama shows every direction from one spot. Moving the camera can reveal a chair hidden behind a sofa and show how much space separates them. The first experiment would use those extra views to improve detection and keep real walking paths open in one room.

## Record a test room

1. Take a 360° still for comparison. Leave the furniture in place for both captures.
2. Record a slow 30–60 second loop around the room. Keep the camera level, the floor visible and the lighting steady. Avoid capturing people or personal information.
3. Walk past both sides of large furniture where possible. Keep familiar objects in view as you move so successive frames overlap. Turning in place alone gives little information about distance. See [COLMAP’s capture guidance](https://colmap.github.io/tutorial).
4. Return near the starting point. For a later multi-room test, record a separate continuous walk through a doorway with views of both sides.
5. In [Insta360 Studio](https://onlinemanual.insta360.com/studio/en-us/operation-guide/file-management/instructions-for-vr-panoramic-video-editing-and-export), choose **2:1 (360° Panorama)** and export the stitched video. Check that you can look all the way around during playback. Keep the original recording and the comparison still.

## Proposed workflow

The owner would select a building, home type and floor on the Boston map, then upload the stitched walkthrough. Video would use a separate upload path because the current form accepts images up to 25 MiB. A background job would produce a draft for review. The owner could check detected objects against the source frames, hide mistakes and test the walking paths before saving the home to the local map.

| Stage | Proposed processing |
| --- | --- |
| Select frames | Use FFmpeg to extract overlapping views. Skip blurry frames and near duplicates while keeping views that reveal new surfaces. |
| Align views | Convert panoramas into overlapping perspective views with known directions. Evaluate COLMAP or a SLAM system to recover camera positions and orientations in a shared coordinate system. |
| Detect and track | Reuse the [photo models](../README.md#how-v001-builds-a-room) including YOLO11m-seg for furniture, SegFormer B2 for surfaces and Depth Anything V2 for relative depth. Evaluate SAM 2 for tracking object masks between frames. |
| Combine observations | Match objects by their location, appearance and shape. Merge repeated views of the same sofa, keep adjacent chairs distinct and exclude moving people from permanent obstacles. |
| Build and review | Evaluate Open3D for combining depth observations. Save the room boundary, furniture footprints and a clear starting position in the [room plan](../lib/v001/types.ts) used by React Three Fiber. Retain frame references for review. |

After review, the home would link to the selected `buildingId` and floor. The street, entrance and elevator could use the existing visit flow. Adding a video would leave the outdoor map unchanged.

## Compare video with a single photo

Before reviewing either reconstruction, list the visible furniture and a few routes you can walk in the real room. Compare both drafts against that same reference.

- Count missed objects, duplicates and false detections. Include one object hidden from the still camera but visible in the walkthrough.
- Walk the same routes in both reconstructions. Check for blocked passages and places where the player can pass through solid furniture.
- Record processing time, peak memory and storage on the same machine. If camera tracking fails, offer a sharp frame for the existing photo workflow.

Video cannot recover surfaces that never appear in the recording. Mirrors, blank walls and motion blur can also disrupt alignment. Dimensions remain estimates. No performance or accuracy gains have been measured yet.

## Later experiments

Once the single-room comparison works, test connected rooms across doorways. Separately, evaluate **3D Gaussian splatting** for a more photographic view in Three.js. Keep a separate collision mesh for walking so visual detail and movement can be tested independently.
