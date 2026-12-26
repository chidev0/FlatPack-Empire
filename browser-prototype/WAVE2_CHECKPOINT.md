# Wave 2: working checkpoint

> **Background only.** Start with `HANDOFF_WAVE2.md`.

Continuation notes for whoever picks this up next, including me after a usage limit.
The assignment is `handoff.local/Wave-2/START_WAVE_2.md`; it wins over the longer brief beside it.
Write only inside `browser-prototype/` and append to `handoff.local/FROM_CLAUDE.md`. No commits.

## Safety net

- Wave 1 source, recoverable: `.qa-screenshots/_snapshots/wave1-source/` (tar, checksums, README).
- Protected Java trees, before: `.qa-screenshots/_snapshots/protected/*.before.*`. Diff them again at the end.
- Wave 1 performance and motion evidence: `.qa-screenshots/wave1/`.

## Art direction: drawn, then built

The world is an assembly drawing somebody coloured in.

- Warm ink contours in post (depth creases, silhouettes, part keys). Never black; the line is a darker, warmer version of what it outlines. Fades with distance.
- Matte printed colour, birch grain as line work, satin floors instead of mirrors.
- Winter light. Low sun from the south, short days, blue shadow, paper lamps. Day 1 is cold with snow; Day 54 is a thaw, rain on snow, which is why the pipe goes.
- One motif: the little hex key that is also a wren. Staff patch, bag, bin signs, showroom path marks.
- People are picture-book figures: sculpted smooth forms, inked faces that survive every distance, winter silhouettes.

## The building (metres, +x east, +z south, y up)

Store x -38..54, z -34..34, minus a staff yard notch in the north-west corner (x < -26, z < -15).
Two storeys west of x = -4; the warehouse east of it is full height. Upper floor at y = 5.

Ground: lobby (south-west, double height), passage to the front, returns, market hall under the showroom,
staff annex (north), the Crossing (x -4..9) with Bay 1 and the feature desk, six aisles running east-west,
tills, exit hall with the bistro, receiving along the north wall with the docks facing a separate yard.

Upstairs: living, kitchens, workspaces, bedrooms, children, the 28 m2 home, threshold, landing over the
warehouse, window restaurant above the car park, manager's office with wired glass onto the showroom.

Connectors: escalator up (lobby), escalator down (landing to market hall), a stair beside each, one glass lift, one staff stair.

## Order of work

A. Two-floor simulation, routing, journeys, tests
B. Shell, camera, tablet cutaway (exploded view)
C. People
D. Look development: one room, one aisle, one person in motion
E. Furnish everything, outside
F. Pallet chain, Tuesday, Day 54, promises, trade-offs, hands-on work
G. Quiet HUD, tablet, radio, sound
H. Tests, captures, performance, play-through, report

## Resume here

See `RESUME_CHECKPOINT.md`. It is newer than this file and wins where the two differ.
In particular, the "still Wave 1" list further down is out of date.

## Status

- [x] **A. Simulation.** Compiles (`npx tsc --noEmit -p tsconfig.pure.json`), 19/19 tests, ninety days in 3 to 5 s.
  Conservation is checked hourly for ninety days: stock, lots, pallets, trolleys.
  Doing nothing ends around $240k on Day 90 with $300k owed (Wave 1: about $270k), so the debt still bites.
- [ ] **B. Shell, camera, tablet cutaway.** `src/render`, `src/app`, `src/ui`, `src/audio` are still Wave 1 and do not
  typecheck against the new simulation. That is expected until B is done. `npm run build` fails until then.
- [ ] C to H as above.

### What the simulation gives the renderer

- `sim/layout.ts`: walls, doorways, flights, lift, voids, ceilings, docks, lanes, racks, staging slots. Structure only.
- `sim/furniture.ts`: every piece of furniture with kind, level, position, rotation and size. `DECKS`, `COLUMNS`, `OBSTACLES`.
- `sim/pois.ts`: every place somebody can stand, with `y`, `face`, `rest` (sit height), `along` (showroom path order).
- `Walker` (staff and shoppers): x, y, z, previous px, py, pz, yaw, `trail` (corners passed this tick), `ride` (lift).
- `state.cars`, `state.bus`, `state.trolleys.out[k]`, `state.floor` (pallets on painted boxes), `state.lift`, `state.lights`,
  `state.lunch`, `state.asks`, `state.stories`, `state.promo`, `state.hands`.

### Renderer, phase B: what is written and what it expects

Everything below type-checks on its own. None of it has been seen running in the game yet.

- `app/footing.ts`: `floorUnder`, `blocked`, `flightUnder`, `inCabin`. Pure. Stairs, escalators, lift cabin, docks, trailers, parked cars.
- `render/camera.ts`: `CameraRig` with `ground`, `level`, `showing`, `storey` (tablet floor switch via `show(level)`), `apart` (0..1, how far
  the upper storey has come off), `follow(who)`, `standAt(x, z, yaw, level)`, `cabin {liftY, liftOpen}` (the crowd must fill it each frame),
  `centre()` returns `y` too.
- `render/fixtures.ts`: `LAMPS`, `STRIPS`, `BAY_ROWS`, `FEEDS` (eight circuits), `HIGH_BAY`.
- `render/glsl.ts`, `light.ts`, `materials.ts`, `groundplan.ts`: light volume with two lamp layers and a dimmer per circuit, sun and key shadow
  maps, floors for both storeys, `UPPER` define, `uLift/uGone/uCastUp`, stroke number in alpha for the contour pass.
- `render/palette.ts`, `surfaces.ts` ("block" replaced "grass").
- `render/shell.ts` (`Parts`, `buildShell`, `ballast`, `DECK_Y`, `RISER`), `render/flights.ts` (`buildFlights`, `stepShape`, `cabinShape`),
  `render/racks.ts` (`LEVELS`, `RACK_TOP`, `rackPen`, `faceYaw`, `buildRacks`), `render/fitout.ts` (tills, docks, doors, valve; `beaconAt`, `SLIDERS`),
  `render/wayfinding.ts` (`topOf`, `buildWayfinding`). These replace `render/store.ts`, which goes.
- Print shop: `press.ts`, `hand.ts` (single-stroke handwriting), `manual.ts` (assembly drawings, the wren), `signs.ts`, `paper.ts`.
  `signs(soft, decal, upper)` samples all three sheets; `world.ts` must set `U.uPoster.value = shop.poster`.

Still Wave 1 and to be rewritten: `stage.ts`, `world.ts`, `mood.ts`, `post.ts`, `props.ts`, `crowd.ts`, `people.ts`, `furnish.ts` (new kinds),
`outside.ts`, `murals.ts` (delete; now in `wayfinding.ts`), `effects.ts`, `app/*`, `ui/*`, `audio/*`, `scripts/capture.mjs`.

Temporary, remove before finishing: `scripts/_proof.mjs` and `.qa-screenshots/proof/` (needs `npx vite --port 5391` running).

### Decisions worth keeping

- One tick is 1.8 s at 1x (`TICK_SECONDS` in `app/session.ts`, still to change). A deliberate deviation from 0.75 s: at 0.75
  people had to skate. Opening hours last about 25 minutes at 1x, 12 at 2x.
- The rota pays for three tills and four after 16:00. Past that Soren waits for five people a till, or for you.
- Breaks: one per role at a time, never the kitchen at lunch, never the tills after school.
- The day-one promise: LEAVE_EARLY at 15:20, Dana on Checkout 6 from 16:32, due 17:00, broken at 17:25.

Useful scripts: `node scripts/plan.ts out/` draws both floors and lists clashes and unreachable places.
