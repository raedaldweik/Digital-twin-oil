# Sahra-1 gas plant twin

An interactive 3D digital twin of a gas processing facility, built to be the whole
application rather than a widget inside a dashboard. Orbit the plant, click any of
the 16 tagged assets to inspect it, switch between four views of the same model,
and trigger incidents to watch them develop and be diagnosed.

![Overview of the plant at golden hour](docs/overview.jpg)

| Night, with the site lit | Close-up with lens blur |
| --- | --- |
| ![The plant at night](docs/night.jpg) | ![Amine contactor at night](docs/closeup-night.jpg) |

| Inlet compressor train | Under the pipe rack |
| --- | --- |
| ![Motor, gearbox and compressor on their skid](docs/detail-compressor.jpg) | ![Pipe rack columns and their shadows at midday](docs/detail-rack.jpg) |

> **Sahra-1 is a fictional facility.** Every reading in the app is synthetic,
> produced by a simplified process simulation that runs in the browser. It is not
> an operational twin of any real plant.

## What is in it

- **One facility, modelled end to end.** Slug catcher, inlet separator, two inlet
  compressor trains, air cooler, amine contactor and regenerator, hot oil heater,
  mol sieve dehydrators, turboexpander and cold box, demethanizer, residue
  compressor, export metering, NGL spheres, condensate tanks and the flare, joined
  by 26 routed pipe streams on a pipe rack. Around them is a working site:
  utility and firewater mains, control valve stations, a truck loading bay, a
  power generation and switchgear area, chemical injection, an evaporation pond,
  an accommodation camp with a telecom mast, roads, buildings, fence and lighting.
- **Four views of the same model**
  - *Physical*: painted steel, cladding and concrete, at midday, golden hour or
    night. See "The physical view" below.
  - *Health*: the site turns to clay and each asset takes its condition colour.
  - *Flow*: a dark site with every stream coloured by service and animated at a
    speed and width that follow its simulated flow; the current bottleneck glows.
  - *Thermal*: surfaces coloured on a diverging scale around ambient, from the
    cryogenic section (blue) to the fired heater (red).
- **Live telemetry on every asset.** Floating labels in the scene, and an
  inspector with health, utilisation, five-minute trends against alarm limits,
  specifications and maintenance history.
- **Open up the equipment.** Eleven of the sixteen assets can be opened from the
  inspector, and every part inside is labelled, many with a live reading. See
  "Inside the equipment" below.
- **Three incidents you can trigger**: compressor bearing wear, air cooler fan
  failure and dehydrator moisture breakthrough. Each one develops over a couple of
  minutes, raises alarms, predicts time to trip, and ends differently depending on
  the operator actions you take.
- **Twin Copilot.** A contextual panel that investigates the selected asset or the
  active incident step by step (which readings it pulled, what they show), gives a
  most-likely cause with a confidence, and offers the actions. It is a
  **rule-based diagnostic over the simulated telemetry, not a language model**,
  and the panel is labelled that way. See "Connecting Gemini" below.

### The physical view

- **Time of day.** A switch at the bottom left moves the sun: midday, a low
  golden-hour sun with long shadows, or night. After dark the site lights
  itself: lamp fittings on every platform, stair tower, pipe rack bay and mast,
  lit control-room windows, floodlit process areas and red obstruction beacons
  on the tall structures. Reflections are re-rendered for each time of day.
- **Sky.** Each time of day has a photographed sky (real clouds at midday, a
  low sun at golden hour, a clear night) and the reflections on every surface
  are re-rendered from that same photograph.
- **Light.** The sun does most of the lighting and the sky only fills, so
  shadows are deep and everything sits on the ground. The shadow map follows
  the camera: it covers the whole site from the overview and tightens to a few
  centimetres per texel when you move in close.
- **Surfaces.** Six photo-scanned materials (weathered paint, concrete,
  asphalt, corrugated sheet, dune sand and gravel) are projected onto the
  geometry in the shader, with their real surface relief and roughness, and
  blended at two scales so they do not visibly repeat. On top of the scans,
  insulation cladding is laid in sheets with lapped joints, paint is
  rain-streaked and chipped to rust in places, concrete has expansion joints,
  platforms are open bar grating and buildings show their panel joints. All of
  it fades out in the diagram views, where colour carries data.
- **Site detail.** Every process pad has its kerb, lighting, safety shower,
  extinguishers, gas detectors, transmitters and junction boxes. Columns carry
  risers, relief valves and level bridles. The rack is filled with utility
  lines, expansion loops and drops to each unit.
- **Steelwork and fittings.** Columns and beams are rolled H-sections on base
  plates, flanges are bolted pairs, handrails have toe plates, concrete has
  chamfered edges. The compressor trains carry the most detail: finned motor,
  ribbed gearbox, bolted casing covers, lube oil console, gauge boards and a
  local panel.
- **Lens.** Selecting an asset pulls focus on it and softly blurs the rest of
  the plant. A light grade, a vignette, a touch of sharpening and a trace of
  film grain finish the picture.
- **Life.** The flare smokes when it is taking real load and lights the site at
  night, the heater stack and turbine exhaust carry a faint haze, and a pickup
  patrols the service road.

![Flow view](docs/flow.jpg)

### Inside the equipment

Select an asset and press **Exploded view** or **Cutaway view** in the
inspector. The camera moves in, the asset list folds away, and the unit opens.
What is inside follows the simulation, so an incident shows up there too.
On a phone the parts carry numbered markers instead of labels, and the sheet
at the bottom lists them with their readings.

| Unit | What opens | What you see |
| --- | --- | --- |
| Compressor trains (3) | The upper casing lifts off | Rotor with five impellers, dry gas seals, journal bearings. A bearing that is overheating glows and reports its temperature and vibration. |
| Turboexpander | The casings fade to a ghost and the cartridge is drawn out | Expander wheel, inlet guide vanes, shaft, magnetic and thrust bearings, labyrinth seals, compressor wheel. The rotor turns; speed and vibration are live. |
| Air cooler | Plenums, fan rings, fans and guards lift apart | The tube bundle, and four fans on their shafts. A fan that trips coasts to a stop and says so. |
| Inlet separator | The south face of the shell | Inlet vane, calming baffle, coalescer pack, weir, mist eliminator, and the condensate at its simulated level. |
| Mol sieve dehydrators | The north face of each vessel | Distributor, hold-down layer, the sieve bed, support grid. The loaded part of each bed is shown, the bed under regeneration glows, and the breakthrough incident fills bed B. |
| Amine contactor | A third of the shell, full height | 24 trays with amine crossing them and falling through the downcomers, gas inlet, sump, mist eliminator. |
| Amine regenerator | A third of the shell, full height | Two packed beds, distributors, wash trays, chimney tray, and the sump at its simulated level. |
| Demethanizer | A third of the shell above the reboiler | Stripping trays, chimney tray, the feed inlet where the column widens, rectifying trays. |
| Hot oil heater | A wedge of the firebox and the front of the convection box | Refractory lining, the ring of radiant tubes, eight burners alight, the convection bank. The pass with the hot band shows its skin temperature. |

| Turboexpander | Hot oil heater at night |
| --- | --- |
| ![Turboexpander with its cartridge drawn out](docs/open-expander.jpg) | ![Fired heater with a wedge of the firebox removed](docs/open-heater.jpg) |

| Amine contactor | Mol sieve dehydrators during a breakthrough |
| --- | --- |
| ![Trays inside the amine contactor](docs/open-contactor.jpg) | ![Dehydrator beds, bed B saturated](docs/open-dehydrators.jpg) |

| Inlet compressor | Air cooler with a fan tripped |
| --- | --- |
| ![Exploded compressor](docs/exploded.jpg) | ![Air cooler lifted apart](docs/open-aircooler.jpg) |

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check and build to dist/
npm run preview    # serve the production build
```

Node 20 or newer. The build is fully static (`dist/`, about 8 MB including the
textures and skies), uses relative paths and requests nothing outside its own
folder, so it can be hosted anywhere, including from a sub-path.

### Controls

| Input | Action |
| --- | --- |
| Drag | Orbit |
| Right-drag, or two-finger drag | Pan |
| Wheel, or pinch | Zoom toward the cursor |
| Click an asset or its label | Select and fly to it |
| Click empty ground, or `Esc` | Back to the overview |
| Exploded view / Cutaway view (inspector) | Open the selected unit, or close it again |
| `1` to `4` | Physical, Health, Flow, Thermal |
| Day / Golden hour / Night (bottom left) | Time of day in the physical view |

Append `?dpr=2` to the URL to pin the render resolution when taking stills.

## How it is built

No 3D model files are downloaded. Every piece of equipment is generated in code
from primitives, which keeps the whole scene to roughly 700,000 triangles in
about 380 meshes and means each object is addressable by its tag from the
start. The only downloaded art is the set of scanned surfaces and sky
photographs described under "Textures and skies" below.

```
src/
  sim/        The plant and its behaviour. No rendering code.
    plant.ts    Asset register: tags, limits, specs, maintenance, camera views
    streams.ts  Pipe routes and services
    engine.ts   Fixed-step process simulation, alarms, events, scenarios, KPIs
    copilot.ts  Rule-based investigations (the seam for a language model)
    explode.ts  Which assets open up, and how the camera frames each
  state/      Zustand store: selection, view mode, and a 2 Hz snapshot of the sim
  scene/      React Three Fiber scene
    builder.ts    Merges primitives into one mesh per material; draws steel
                  members as H-sections and lays texture coordinates in metres
    equipment.ts  One builder per asset type, with the internals of each
                  unit that opens
    parts.ts      Parts that move, fade, spin or appear when a unit is opened,
                  and the cut that takes a piece out of a shell
    scenery.ts    Pads, roads, pipe rack, buildings, fence, site detail, dunes
    dressing.ts   Everything between the units: utility and firewater mains,
                  valve stations, loading bay, power generation, pond, camp
    materials.ts  Shared palette with one colour per view mode, and the
                  surface shaders (cladding, paint, concrete, grating, sand)
    textures.ts   Loads the scanned surfaces and sky photographs
    detail.ts     The generated detail texture the shaders also sample
    environment.ts  Reflection maps for day, golden hour and night
    Assets.tsx    Asset nodes, hit areas, labels, the opened-up views and
                  their inspection lamps
    Piping.tsx    Stream tubes and the animated flow overlay
    Atmosphere.tsx  Sky, sun, fog and site lighting for every look
    Life.tsx      Beacons, smoke and exhaust plumes, the patrol pickup
    CameraRig.tsx, Effects.tsx, Flame.tsx
  ui/         The HUD: top bar, asset list, inspector, copilot, charts, legend
  assets/textures/  Packed scans and skies (see below)
scripts/
  fetch-textures.py  Downloads the source scans and repacks them
```

The simulation advances in fixed 0.5 s steps. Each tag has a base value, noise,
a response lag and alarm limits; asset health is derived from how far its tags
sit toward their limits. Flaring, throughput and product rates follow from
compressor capacity and treating performance, so an incident in one unit shows
up downstream.

Stack: React 19, TypeScript, Vite, three.js, @react-three/fiber, drei,
postprocessing (ambient occlusion, depth of field, outlines, bloom), zustand.

### Textures and skies

The surface scans and sky photographs come from [Poly Haven](https://polyhaven.com)
and are in the public domain (CC0). They are repacked small for the web by
`scripts/fetch-textures.py` (Python with Pillow and NumPy): each surface becomes a
1024 px colour image and a second image holding its normal map and roughness, and
each sky is cropped to the part above the horizon.

| Used for | Poly Haven asset |
| --- | --- |
| Desert floor | `aerial_beach_01` |
| Site gravel | `gravelly_sand` |
| Concrete | `concrete_floor_worn_001` |
| Roads | `asphalt_02` |
| Weathered paint | `rusty_metal_sheet` |
| Building sheeting | `corrugated_iron` |
| Midday sky | `kloofendal_48d_partly_cloudy_puresky` |
| Golden-hour sky | `kloppenheim_06_puresky` |
| Night sky | `qwantani_night_puresky` |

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
