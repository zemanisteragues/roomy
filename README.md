# Roam

Explore Boston on foot or by car, ride the elevator to a home and step inside a room reconstructed from a 360° photo.

[Watch the v006 tour](room-explorer/screenshots/v006/tour.mp4) · [Browse the map](room-explorer/screenshots/v006/map.jpg) · [Read the app guide](room-explorer/README.md)

![Driving down Beacon Street in Boston](room-explorer/screenshots/v006/drive.jpg)

## Run the app

For a fresh clone, follow the [installation steps](room-explorer/README.md#try-it) inside `room-explorer/`. In a prepared workspace, start both Next.js and FastAPI from the repository root with these commands.

```sh
cd room-explorer
npm run dev
```

Open [v006](http://127.0.0.1:3000/v006). Press **M** to pick a landmark or a home, **V** to drive and **C** to change the walking camera.

## Workspace contents

- [room-explorer](room-explorer/) contains the app, Python reconstruction code, map data, tests, screenshots and recorded tours.
- The five JPEGs at the repository root and the [Azure Loft JPEG and layered Photoshop file](panorama-luxury-living-room-generative-ai/) are the original inputs. The [sample guide](room-explorer/README.md#what-is-real-in-the-demo) matches each photo to its scene.
- [Boston home flow](work/boston-home-flow.html) illustrates how a map location connects to a building entrance and a reconstructed room.
