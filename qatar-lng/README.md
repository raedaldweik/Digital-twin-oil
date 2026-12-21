# Ras Al Maha LNG terminal twin

An interactive 3D digital twin of an LNG export terminal on the Gulf coast, running in the browser.

Ras Al Maha is a fictional site. Its layout, equipment sizes and operating figures are typical of a real terminal, and every reading on screen comes from a process simulation built into the app, not from a plant.

## What is in it

- **The terminal.** Gas arrives by pipeline, is separated, compressed, sweetened and dried, has its heavier liquids taken out, and is then liquefied in one train: a propane pre-cooling loop, a mixed refrigerant loop and a 53 m coil-wound main cryogenic heat exchanger. LNG runs down to three 160,000 m³ full-containment tanks on the shore, and is pumped out along a jetty to four marine loading arms and a 266,000 m³ carrier.
- **The sea.** The water surface carries moving ripples, a colour that runs from sandy shallows to deep water, foam along the shore, and a live mirror image of the ship, the jetty, the tanks and the lights. A sailing carrier leaves a wake.
- **The carrier.** She loads, settles in the water as cargo comes aboard, lets go her lines, sails, and the next one arrives. The loading arms connect and stow by themselves, and the gangway follows the deck.
- **Three times of day.** Day, golden hour and dusk. It opens at dusk: the west still holds its afterglow, and every lamp fitting on the site is lit, throws its light on the ground, the steel and the tank walls around it, and is reflected in the sea.
- **Four views.** Physical, health (colour by condition), flow (moving streams by service) and thermal (colour by process temperature).
- **Cut-away views.** Fifteen units open up to show what is inside, with labelled parts and live readings. New here: the LNG tank (outer concrete, perlite, the nickel-steel inner tank, the suspended deck, the in-tank pumps and the liquid at its real level) and the main cryogenic heat exchanger (both coil-wound bundles, the mandrel and the refrigerant sprays).
- **Incidents.** Three faults can be started from the bottom bar. Each develops over time, spreads to the units downstream, and can be investigated and recovered. A wet-gas breakthrough at the dehydrators now reaches all the way to the heat exchanger, where ice raises the pressure drop and warms the LNG.
- **A copilot panel** that walks through an investigation step by step. It is rule-based and is not connected to a language model.

## Run it

```bash
npm install
npm run dev
```

Then open the address it prints. `npm run build` type-checks and writes a static site to `dist/`.

Two options can be added to the address:

- `?mirror=0` switches the live reflection in the sea off, for a slower machine.
- `?dpr=1` pins the render resolution to one pixel per screen pixel.

## How it is put together

| Folder | What it holds |
| --- | --- |
| `src/sim` | The plant register, the stream routes, the simulation engine (fixed half-second step), the incidents, the ship and tank logic, and the copilot's reasoning. |
| `src/scene` | Everything drawn in 3D. Equipment is built in code from primitives, with no downloaded models. `Sea.tsx` is the water and its mirror pass, `Lights.tsx` the lamp points, `lampLight.ts` the light those lamps throw on surfaces (added up once into a coarse 3D grid that every material reads), `carrier.ts` the ship, `jetty.ts` the loading platform and arms, `lngTank.ts` and `liquefaction.ts` the new process units, `coast.ts` the shore works. |
| `src/ui` | The panels: top bar, asset list, inspector, charts, copilot. |
| `src/state` | One small store that links the simulation to the interface. |

Built with React, three.js, React Three Fiber and Vite.

## Known limits

- The frame rate has only been checked on a software renderer, not on a range of real graphics cards. The app lowers its own resolution, and then drops the lens blur and the sea mirror, if a device cannot keep up.
- Lamp light has no shadows: a fitting lights what is near it whether or not something stands in between.
- The process model is a teaching model. It reproduces how units affect each other, not rigorous thermodynamics.
- The ship has no cut-away view yet.
