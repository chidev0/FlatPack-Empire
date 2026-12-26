# Wave 2: resume here

> **Out of date since 25 December 2026, evening.** Start with `HANDOFF_WAVE2.md`. The game runs now; the Wave 1 frame times at the end of this file are still the ones to compare with.

Paused 25 December 2026 for the move to Windows. This file replaces the "Resume here" section of
`WAVE2_CHECKPOINT.md`, which stays useful as background. Paths are relative to `browser-prototype/`.

## The short version

- **The two-floor simulation is finished and tested.** It runs headless.
- **The game does not run.** `npm run typecheck` fails with 84 errors, so `npm run build` fails too.
- The new building, furniture, light and camera are written and type-check. **None of it has been drawn in a browser.**
- `src/render/world.ts`, which puts the building together, is still Wave 1. Rewriting it is the next job.
- The people are still the Wave 1 people. The new ones exist only as a design.

## Before the first session on Windows

1. **Copy these by hand. Git ignores both.**
   - `handoff.local/` in the main checkout: the Wave 2 assignment (`Wave-2/START_WAVE_2.md`, which wins over the longer
     `Wave-2/FOR_CLAUDE_WAVE_2.md`) and `FROM_CLAUDE.md`, the report Wave 2 must be appended to.
   - `browser-prototype/.qa-screenshots/`: the **only** copy of playable Wave 1 (`_snapshots/wave1-source/`), the Wave 1
     performance and motion evidence (`wave1/`), protected-file checksums and the measuring scripts (`_snapshots/tools/`).
2. Wave 1 was never committed. A commit made now records half-built Wave 2 only.
3. `proto/browser-2071` had no upstream branch at the time of writing. Fetch `v4-core-simulation` as well: the boundary check needs it.
4. Run `npm ci`. Node 26.15 was used here; `scripts/plan.ts` relies on Node running TypeScript directly.
5. `scripts/capture.mjs` needs three changes on Windows:
   - Chromium path: set the `CHROMIUM` environment variable (the default is a Linux path).
   - `--use-angle=gl-egl` is for Linux. Try `d3d11`.
   - `new URL(...).pathname` gives `/C:/...`. Use `fileURLToPath`.
6. `AGENTS.md` and `CLAUDE.md` contain Linux paths. The rules still apply to the matching Windows folders.
7. If Git converts line endings, the saved checksums will not match. Use `git diff v4-core-simulation -- src/` instead.
8. The Wave 1 frame times below are from Linux. For a fair before and after, unpack the Wave 1 archive and measure it on Windows too.

## Boundaries, in brief

Write only inside `browser-prototype/`, plus an appended Wave 2 section in `handoff.local/FROM_CLAUDE.md`. Never touch the Java `src/`.
No commits, merges or branch switches by Claude. `src/sim`, `src/commands`, `src/npc` and `src/scenarios` import no three, react, window
or document and never call `Math.random()`. No real furniture brand or product names. The mockup pictures show space, not style: Manny does not like how they look.
If something has to give, protect the connected store, believable people and visible consequences first.

## Checks at the pause

| Check | Result |
| --- | --- |
| `npm run typecheck` | **Fails, 84 errors** (table below). It stops before the simulation-only check |
| `npx tsc -p tsconfig.pure.json --noEmit` | Clean |
| `npx vitest run` | 19 of 19 pass, 12.6 s |
| `node scripts/plan.ts <folder>` | 2,423 route nodes, 622 places, no clashes, nothing unreachable |
| All seven building modules, run in Node with a fake canvas | No crashes, no invalid coordinates, every sign they ask for exists |
| `git diff v4-core-simulation -- src/` | Empty. Java files match their starting checksums in both checkouts (87 and 71 files) |
| `npm run build`, browser, `npm run qa:shots` | **Not run.** The build cannot pass yet |

| Errors | File | Cause |
| ---: | --- | --- |
| 55 | `render/store.ts` | Wave 1 building. Delete, do not fix |
| 2 | `render/murals.ts` | Same. Now in `wayfinding.ts` |
| 8 | `render/world.ts` | Step 1 |
| 4 | `app/game.ts` | Old light, focus and picking calls |
| 4 | `app/targets.ts` | Old checkout geometry |
| 2 each | `render/crowd.ts`, `audio/sound.ts`, `ui/minimap.ts` | `DECKS` and `FURNITURE` moved to `sim/furniture.ts` |
| 2 | `ui/card.ts` | Needs `CUP-06` and the new shopper states |
| 1 each | `ui/panels.ts`, `app/portraits.ts`, `app/marks.ts` | New task kinds; `focus.y`; `CUP-06` |

A type-check pass will not find everything. `crowd.ts` still puts everyone at ground height, for example.

## What is finished, half-wired and not started

**Finished and tested, headless**

- Two-floor layout, furniture plan, routing, stairs, escalators, lift (`sim/layout`, `furniture`, `pois`, `nav`, `walk`).
- Shopper journeys from car or bus through the showroom, pickup, checkout and home; companions, trolleys, lunch, returns.
- Deliveries with last-in-first-out trucks, painted staging slots, overflow, damage quarantine, reserve and stock lots.
- Staff rota, tasks, breaks, questions from staff, and Dana's promise through to the next day.
- Orders and radio, including new hands-on ones: work a till, scan, move a pallet, switch lights, call the lift.
- Scenarios: `day-one` (a Tuesday, seed 1204) and Day 54 (seed 5411).

**Written and type-checked, never drawn**

- Building: `shell`, `flights`, `racks`, `fitout`, `wayfinding`, `groundplan`, `surfaces`, `palette`.
- Furniture: `furnish` places all 58 kinds (221 pieces) and dresses the rooms. The pieces are in `pieces`, `rooms` and `trade`.
- Outside: `outside`, `trees`, `vehicles`. Stock, pallets, trucks, cars and trolleys: `props`.
- Light and picture: `light`, `fixtures`, `mood`, `glsl`, `materials`, `stage`, `post`.
- Print: `press`, `signs`, `hand`, `manual`, `paper`. Camera and footing: `render/camera.ts`, `app/footing.ts`.

Expect shader compile errors on the first run. TypeScript cannot see inside them.

**Still Wave 1**

- `render/{world,crowd,people,effects,overlay,body,looks,pose}.ts`, `app/{game,session,targets,marks,input,portraits}.ts`, `ui/*`, `audio/*`, `scripts/capture.mjs`.

**Not started**

- New characters, the look pass, quiet HUD, floor-aware tablet interface, and sound for the new building.
- Hands-on work and Dana's promise as something you can play. The rules exist; the interface does not.
- Sea and ferry, sliding door leaves, moving escalator steps, lift cabin, light switches, the player's own pallet jack.
- Browser tests, new captures, Wave 2 performance figures, play-through, handoff report.

## Architecture decisions to keep

**Building.** Metres; x east, z south, y up; upper floor at y 5. Yaw 0 faces south, a quarter turn faces east. Store is x -38..54, z -34..34, two storeys west of x -4 and full height east of it.
- Upstairs: a winding route through living rooms, kitchens, workspaces, bedrooms, children's rooms and a 28 m2 home, then a landing over the warehouse and a window restaurant.
- Downstairs: lobby, market hall, the Crossing, six self-pick aisles, eight lanes, bistro, and receiving along the north wall.
- Layout data lives in `sim/`. The renderer reads it and never keeps its own copy.
- `state.display`, stock, pallets and trolleys are drawn one for one from the simulation. Do not add decorative stock that looks countable.

**Movement.** One floor-aware route graph with four modes: `ON_FOOT`, `WITH_CART`, `CREW`, `HAULING`. A `Walker` has x, y, z, its previous position and a `trail` of corners passed in that tick, so the renderer can follow the path without cutting corners.

**Time.** One tick is one game minute. `TICK_SECONDS` in `app/session.ts` should go from 0.75 to **1.8** (not changed yet), because at 0.75 people have to skate. This departs from the contract on purpose and belongs in the report.

**Tablet.** It shows one storey. The upper one lifts away: `rig.apart` 0..1 drives `U.uLift = apart * 15`. Upper meshes use materials made with `upper: true`. No second scene.

**Light.** A baked light volume with a dimmer for each lighting circuit, plus three shadow maps: building in the sun, people underfoot, people in the sun. Each storey bakes its own floor shadow.

**Art direction: "drawn, then built".** Warm ink contours, matte printed colour, birch grain as line work, low winter sun. The motif is a hex key that is also a wren.

**People (design only).** Sculpted garments on 23 to 26 bones; near, mid and far meshes with nobody ever disappearing; faces drawn in the shader so they read at distance; planted feet; hands on the `GRIP` points in `vehicles.ts`; companions; about 400 at once. Today: 17 bones, two detail levels, 256 at once.

**Balance.** The desk trade-off is appeal 91% to 87% against a trolley turning space of 1.3 m to 3.8 m, where 2.1 m is needed. Doing nothing must still lose to the debt.

## Next five steps

**1. Rewrite `src/render/world.ts`.** Keep the old order of work, loading messages and `World` fields (`shop, props, crowd, effects, patch, floor`).
- Set `U.uSurf`, `U.uAtlas = shop.atlas`, `U.uPoster = shop.poster`, `U.uPaper = shop.paper.texture`.
- Fill one `Parts` (`shell.ts`) by calling `buildShell, buildFlights, buildRacks, buildFitout, buildWayfinding, furnish, buildOutside`, each with `(parts)`. Then `plantTrees(stage)`.
- `Prints` already records its sheet per quad. The old proxy that separated prices is not needed.
- Layers: `ground, racks, tills` on MIRRORED + STATIC; `upper` on MIRRORED + STATIC_UP; `high, under, upperHigh` on MIRRORED + SHELL; `outside` as in Wave 1; `far` MIRRORED only.
- Two floors through `floors(soft, plan, rect, softRect, upper)` with `groundPlans()`, `PLAN_RECT` and `SOFT_RECT`. Ground plane x -130..150, z -130..104. Upper plane at y 5 from `UPPER_FLOORS`, minus the lift shaft.
- Voxels: all indoor builds plus `ballast()`. Then `lampTables()`, `bakeFloorShadow` once per level, `bakeLight`.
- Ceiling light tubes as a `Pool` tinted by `light.tubes`. The sea goes south of z 104.

**2. Get the type-check clean.**
- `marks.ts` and `targets.ts`: use `VALVE_AT` from `sim/layout.ts`. Then delete `store.ts` and `murals.ts`.
- `crowd.ts`: real heights plus `DECK_Y`, draw people outside, fill `rig.cabin`.
- **Trap:** `props.update()` now fills pools that `crowd.update()` clears. Remove those clears and flushes from `crowd.ts` and use this order: `props.begin()`, `props.update()`, crowd, `props.end()`.
- `people.ts`: the vertex shader must output `flat out float vUp`, apply `uLift * vUp`, and respect `uCastUp` when casting.
- `game.ts`: `light.update(s, dt, cut, eye)`, `stage.focus.y`, `stage.mirrored`, `uLift`, `uGone`, `uCastUp`, picking per storey. `goTo` must not teleport the player.
- Set `TICK_SECONDS` to 1.8.

**3. First walk in Chromium.** Fix shaders, then go from car park to showroom, landing, warehouse, tills and exit. Then add the missing moving parts:
- Door leaves (`SLIDERS`), escalator steps (`stepShape`), lift (`cabinShape`), the player's jack.
- Light switches, as `SWITCHES` in `sim/hands.ts` (x, z, level): lobby -29.02, 25, 0; showroom -34, 12.98, 1; restaurant -7.4, 17.19, 1; market -22.3, 9.6, 0; tills 4.4, 24.1, 0; warehouse -4.3, 8.3, 1, on the landing rail so the racks light up row by row as the reveal.
- Watch geometry: the building is about 1.3 million triangles before people, stock and trees. `gondola` (231k for 10) and `plantTable` (112k for 5) are the first to trim.

**4. Build the new people**, as designed above. Judge them in motion: one shopper followed from car to car, a loaded trolley turning, somebody approaching from far away.

**5. Then, in order:** look pass; Tuesday, the flood and hands-on work in play; quiet HUD, tablet, radio and sound; tests, captures, performance, play-through and report.

Small known gaps: the lunch question rarely comes up on a Tuesday; `npc/margo.ts:143` uses "He" for Kovacs and should not; `scripts/_proof.mjs` and `.qa-screenshots/proof/` are temporary and should go before Wave 2 ships.

## Numbers to compare against

Measured earlier on 25 December, before the renderer work:

- Ninety days simulate in 3.1 to 4.5 s (contract 10 s, own goal under 2 s, not met).
- Tuesday, seed 1204: 502 visitors, 234 buyers, 117 plates, nobody stranded.
- Day 54, order given at once: 8 birch pallets saved and 1 soaked. After 25 minutes 11 and 4; after 60 minutes 5 and 10.
- Doing nothing for ninety days ends with $236k to $244k against $300k owed.

Wave 1 frame times in ms (Linux, RTX 4060, ANGLE on OpenGL ES 3.2, high quality, 1920 x 1080, uncapped):

| Scene | Median | p95 | p99 | Max | Mean |
| --- | ---: | ---: | ---: | ---: | ---: |
| Saturday, floor | 6.5 | 11.3 | 14.1 | 16.0 | 7.53 |
| Saturday, tablet | 6.0 | 10.7 | 11.3 | 14.1 | 6.99 |
| Tuesday, floor | 4.1 | 7.8 | 10.3 | 12.0 | 4.76 |
| Tuesday, tablet | 5.0 | 9.5 | 9.9 | 13.1 | 5.78 |
