# Sahra-1 gas plant twin

An interactive 3D digital twin of a gas processing facility, built to be the whole
application rather than a widget inside a dashboard. Orbit the plant, click any of
the 16 tagged assets to inspect it, switch between four views of the same model,
and trigger incidents to watch them develop and be diagnosed.

![Overview of the plant in the physical view](docs/overview.jpg)

> **Sahra-1 is a fictional facility.** Every reading in the app is synthetic,
> produced by a simplified process simulation that runs in the browser. It is not
> an operational twin of any real plant, and the app says so on screen at all times.

## What is in it

- **One facility, modelled end to end.** Slug catcher, inlet separator, two inlet
  compressor trains, air cooler, amine contactor and regenerator, hot oil heater,
  mol sieve dehydrators, turboexpander and cold box, demethanizer, residue
  compressor, export metering, NGL spheres, condensate tanks and the flare, joined
  by 26 routed pipe streams on a pipe rack, on a site with roads, buildings,
  fence and lighting.
- **Four views of the same model**
  - *Physical*: painted steel, cladding and concrete under desert daylight.
  - *Health*: the site turns to clay and each asset takes its condition colour.
  - *Flow*: a dark site with every stream coloured by service and animated at a
    speed and width that follow its simulated flow; the current bottleneck glows.
  - *Thermal*: surfaces coloured on a diverging scale around ambient, from the
    cryogenic section (blue) to the fired heater (red).
- **Live telemetry on every asset.** Floating labels in the scene, and an
  inspector with health, utilisation, five-minute trends against alarm limits,
  specifications and maintenance history.
- **Exploded compressor view.** The three compressor trains open up: the upper
  casing lifts off, and the rotor, dry gas seals and journal bearings separate and
  are labelled. A bearing that is overheating in the simulation glows.
- **Three incidents you can trigger**: compressor bearing wear, air cooler fan
  failure and dehydrator moisture breakthrough. Each one develops over a couple of
  minutes, raises alarms, predicts time to trip, and ends differently depending on
  the operator actions you take.
- **Twin Copilot.** A contextual panel that investigates the selected asset or the
  active incident step by step (which readings it pulled, what they show), gives a
  most-likely cause with a confidence, and offers the actions. It is a
  **rule-based diagnostic over the simulated telemetry, not a language model**,
  and the panel is labelled that way. See "Connecting Gemini" below.

| Flow view | Exploded compressor during a bearing fault |
| --- | --- |
| ![Flow view](docs/flow.jpg) | ![Exploded compressor](docs/exploded.jpg) |

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check and build to dist/
npm run preview    # serve the production build
```

Node 20 or newer. The build is fully static (`dist/`), uses relative paths and
makes no network requests, so it can be hosted anywhere, including from a
sub-path.

### Controls

| Input | Action |
| --- | --- |
| Drag | Orbit |
| Right-drag, or two-finger drag | Pan |
| Wheel, or pinch | Zoom toward the cursor |
| Click an asset or its label | Select and fly to it |
| Click empty ground, or `Esc` | Back to the overview |
| `1` to `4` | Physical, Health, Flow, Thermal |

Append `?dpr=2` to the URL to pin the render resolution when taking stills.

## How it is built

No 3D model files are downloaded. Every piece of equipment is generated in code
from primitives, which keeps the whole scene to roughly 250,000 triangles in
about 290 draw calls, loads instantly, and means each object is addressable by
its tag from the start.

```
src/
  sim/        The plant and its behaviour. No rendering code.
    plant.ts    Asset register: tags, limits, specs, maintenance, camera views
    streams.ts  Pipe routes and services
    engine.ts   Fixed-step process simulation, alarms, events, scenarios, KPIs
    copilot.ts  Rule-based investigations (the seam for a language model)
  state/      Zustand store: selection, view mode, and a 2 Hz snapshot of the sim
  scene/      React Three Fiber scene
    builder.ts    Merges primitives into one mesh per material
    equipment.ts  One builder per asset type, incl. the separable compressor
    scenery.ts    Pads, roads, pipe rack, buildings, fence, dunes
    materials.ts  Shared palette with one colour per view mode
    Assets.tsx    Asset nodes, hit areas, labels, fans, exploded internals
    Piping.tsx    Stream tubes and the animated flow overlay
    Atmosphere.tsx, CameraRig.tsx, Effects.tsx, Flame.tsx
  ui/         The HUD: top bar, asset list, inspector, copilot, charts, legend
```

The simulation advances in fixed 0.5 s steps. Each tag has a base value, noise,
a response lag and alarm limits; asset health is derived from how far its tags
sit toward their limits. Flaring, throughput and product rates follow from
compressor capacity and treating performance, so an incident in one unit shows
up downstream.

Stack: React 19, TypeScript, Vite, three.js, @react-three/fiber, drei,
postprocessing (ambient occlusion, outlines, bloom), zustand.

## Taking it further

### Real or streamed telemetry

`src/sim/engine.ts` exposes one object, `sim`, that the rest of the app reads
(`sim.assets[id].values`, `sim.streams`, `sim.alarms`, `sim.history(key)`).
To drive the twin from a backend, keep that shape and fill it from a WebSocket
or server-sent events instead of `advance()`. On Google Cloud the usual path is
Pub/Sub for ingestion, BigQuery for history, and a small Cloud Run service that
fans the latest values out to browsers.

### Connecting Gemini

`investigate()` in `src/sim/copilot.ts` returns a structured investigation:
ordered steps, each naming a tool, its arguments and what came back, then a
conclusion. That is the same shape as a tool-calling agent run, so the swap is:

1. Expose the step tools (`query_telemetry`, `compare_assets`, `forecast`,
   `search_maintenance_history`, `list_alarms`, ...) from a Cloud Run service.
2. Have Gemini on Vertex AI (or an ADK agent) call them and stream its steps.
3. Render the stream in `CopilotPanel.tsx`, which already draws that shape.

Keep the API key on the server. Nothing in the browser build should hold a
credential.

### Higher-fidelity models

If you later buy or commission equipment models, export them as GLB, name each
node with its asset tag, and load them in place of the builders in
`scene/equipment.ts`. Selection, labels, view modes and outlines key off the
tag, not the geometry.
