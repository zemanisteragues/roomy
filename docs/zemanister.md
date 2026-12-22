# Zemanister architecture and room explorer design notes

This review covers the sibling repository at commit `00f0030` (`outpost-portfolio` 0.1.0). Paths below are relative to that repository. The review used the source, lockfile and project documentation. It did not install packages, build or run Zemanister.

## What happens on a visit

Zemanister is a browser-based portfolio. You drive a rover to exhibits, play challenges, take photos and travel between 13 worlds. The browser generates the scenery, simulates motion and saves progress locally. It has no application server, database or image reconstruction pipeline.

1. **Boot.** Vite loads `index.html` and `src/main.ts`. The entry point migrates old storage keys and reads URL options. `Game.create` in `src/core/game.ts` initializes the Three.js WebGL renderer, perspective camera, scene, Rapier world and shared services. These appear in a typed `GameContext` defined in `src/types.ts`. The DOM interface starts early to show progress. The app waits for bundled fonts before drawing signs, installs common systems and the Moon, then adds the rover, camera, audio, tools and post-processing.
2. **World loading.** `src/contract/ids.ts` defines stable world and place IDs. `src/worlds/index.ts` registers each world's data and code. Definitions describe ground, gravity, handling, sky, places and activities. A world's `pack.ts` constructs its sites and registers systems. The Moon ships with startup. `src/core/worlds.ts` loads other packs on demand. All worlds share a scene and physics simulation at different coordinates. World groups control visibility. `src/core/stream.ts` builds nearby scenery within a frame budget and looks ahead along the rover's velocity.
3. **Movement.** `src/input/input.ts` merges keyboard, touch and gamepad axes into a `ControlState`. Discrete actions use the synchronous typed bus in `src/core/events.ts`. Opening a menu neutralizes driving input. In `src/vehicle/rover.ts`, a dynamic chassis uses Rapier's raycast vehicle controller. `src/vehicle/tuning.ts` defines its dimensions and suspension in metres, with +Y up, +X right and −Z forward. World-specific handling comes from `feel.ts`. The visual rig and effects live separately in `src/vehicle/mesh.ts` and `effects.ts`.
4. **Frame order.** The animation loop budgets streaming work, accumulates elapsed time and runs up to four 1/60-second simulation steps per frame (`src/config.ts`). Each step invokes active systems' `fixedUpdate` before Rapier advances. `src/core/physics.ts` tracks previous and current poses and interpolates positions and rotations for drawing. The loop calls `update` for animation and camera work, then draws. It discards excess backlog after a stall.
5. **Camera and rendering.** `src/core/camera.ts` moves from the start orbit to the chase view. Dragging changes the orbit. The V key selects the cockpit in `camera/seat.ts`. The chase camera uses rays to avoid obstructions and the cockpit uses a swept sphere (`camera/occlusion.ts`). `src/render/bend.ts` changes the appearance of curved worlds while physics stays level. `src/render/postfx.ts` adds bloom and compositing with a direct rendering fallback. `src/core/quality.ts` manages pixel ratio, shadows, detail and streaming distance.
6. **Interaction and persistence.** `src/core/interactions.ts` tracks nearby prompts and zone changes. `src/core/activities.ts` handles clocks, medals and personal bests. The DOM HUD, dialogs, map, photo mode and tools in `src/ui/` consume events and shared state. `src/world/flight/` coordinates trips and loading. Browser storage keeps records, settings and progress across visits.

## Assets, builds and verification

The reference constructs geometry and materials in `src/world/` and `src/worlds/`, draws in-world text on canvases and synthesizes sound through Web Audio in `src/audio/` after a user gesture. `public/` contains only a favicon and preview image. The reference contains no ready-made scanned room or exported vehicle model.

| Role | Versions resolved in `package-lock.json` |
| --- | --- |
| Renderer and physics | `three` 0.187.0, `@dimforge/rapier3d-compat` 0.21.0 |
| Local fonts | `@fontsource-variable/space-grotesk` and `@fontsource-variable/jetbrains-mono` 5.3.1 |
| Type checking and builds | `@types/three` 0.187.0, `typescript` 7.0.2, `vite` 8.4.1 |
| Browser testing | `playwright-core` 1.65.2 |

Node tests in `tests/*.test.mjs` use Vite's `runnerImport` to exercise game logic without WebGL. The browser scripts in `scripts/` exercise a running instance. `shot.mjs` drives inputs and captures screenshots, while `perf.mjs` checks rendering budgets. `window.__zemanister` exposes readiness, poses, statistics and paused stepping for repeatable checks. GitLab CI validates scripts and tests, type-checks and builds the static `dist/` site.

## Applying the patterns to a room

- Let a client-side React Three Fiber canvas own the render loop in Next.js. Use `useFrame` for motion and camera updates, and React for menus and other infrequent changes. Keep all imports and generated files inside the new project.
- Agree on the scale, coordinate system, spawn, floor and collision bounds between Python and the viewer. Give the walker and the car separate movement rules while sharing the same physical space. Resolve camera clearance separately from vehicle clearance.
- Treat the three supplied 640 × 640 JPEGs as independent views. Each shows a different location and lacks full spherical coverage. A picture can supply texture and estimated depth. The shape and scale of unseen surfaces remain assumptions. A stitched panorama adds coverage from one point. Overlapping captures from distinct positions support recovery of camera translation and scene geometry.
- The other living room samples add two 2:1 images and a wide partial image. Decode these into separate scenes and preserve their own textures. A 2:1 aspect ratio alone cannot guarantee a seamless spherical projection.
- Verify both the model and its use. Check geometry, textures and bounds in processing tests. In the browser, wait for a drawn scene, move through it, check collision limits, switch views and compare screenshots taken from known poses.
