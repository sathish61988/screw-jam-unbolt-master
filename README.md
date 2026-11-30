# Screw Jam: Unbolt Master

![Screw Jam: Unbolt Master](preview.png)

A 25-level craftsman wooden workshop screw-sorting puzzle game built with HTML5 Canvas and WebAudio. Unbolt 3D brass-rimmed metallic screws from suspended, overlapping lacquered acrylic plates, sort matching colors into 3-slot toolboxes, and watch plates swing on single-screw pivots and drop free under gravity.

## Features

- **25 Progressive Levels:** Scales from 3–4 plate warmup boards (2–3 colors) up to 10–13 interlocking plates with 6 screw colors, wide beams, vertical strips, and L-shaped plates.
- **2D Rigid-Body & Pendulum Physics:** Plates lock with 2+ screws, swing dynamically around their single remaining screw under gravitational torque with damping, and drop off when unbolted.
- **True Plate Occlusion:** Lower-layer screws covered by upper plates are blocked until the upper plate swings clear or falls away.
- **Craftsman Wooden Workshop UI:** Vertical wood-plank backdrop, dark walnut & antique-brass HUD panels, recessed wooden buffer sockets, and synthesized WebAudio mechanical SFX.
- **CrazyGames SDK v3 Ready:** Integrated lifecycle events (`loadingStart/Stop`, `gameplayStart/Stop`) and Rewarded/Midgame ad hooks with a 3-second localhost test overlay.

## Controls

- **Tap / Click a Bolt:** Unscrew an exposed 3D bolt into a matching active toolbox or buffer hole.
- **Unlock Box (Ad):** Open extra toolbox slots.
- **+1 Hole (Ad) / Auto-Match (Ad) / Smooth Plate (Ad):** Expand buffer capacity, auto-match 3 screws, or clear the topmost plate.

## Run Locally

Serve the repository root with any static HTTP server (ES modules require HTTP rather than `file://`), for example:

```sh
npx serve .
```
