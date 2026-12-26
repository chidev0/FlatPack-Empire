# Wave 2: handoff, 25 December 2026

For the Claude instance that picks this up on Manny's Linux partition. Work paused on Windows in the middle of step 5 of 10.
This file replaces `RESUME_CHECKPOINT.md` and `WAVE2_CHECKPOINT.md` wherever they differ. Paths are relative to `browser-prototype/`
unless they start with `docs/` or `handoff.local/`.

## In short

- **The game runs and is playable.** New two-floor store, new people, doors, escalators, lift, light switches, and a camera that follows
  one shopper from the car, through both floors and the tills, back to the car.
- Typecheck, 19 of 19 tests and `npm run build` pass. No console errors in the last browser run.
- **Next job: the visit slip** (step 5, below). Then steps 6 to 10, none of which is started.
- **Not measured or checked yet:** frame times on any machine, `npm run qa:shots`, the flood in the new building, pressing `V` with a real key.
- Ninety days without playing now ends about $22k lower than at the last commit, and may break the 10 s limit. See "Numbers".

## Start

```bash
cd /home/chi/IdeaProjects/FlatPackEmpire/.worktrees/browser-proto
git status --short                                  # expect nothing; if there is something, ask Manny before touching it
git pull --ff-only origin proto/browser-2071
cd browser-prototype
npm ci && npm test && npm run build
npm run dev -- --port 5173 --strictPort --host 127.0.0.1
```

Then open `http://127.0.0.1:5173/?scenario=day-one` (Tuesday) or `?scenario=bay1-flood` (Day 54). Look at the console on the first run:
the shaders were last compiled by Direct3D on Windows, not by OpenGL.

## The assignment

`handoff.local/Wave-2/START_WAVE_2.md` wins over the longer `FOR_CLAUDE_WAVE_2.md` beside it. On Windows both were read from
`docs/wave2/`, because `handoff.local/` is ignored by Git and was not there.

What Manny has said in chat since, word for word:

- "When you approach the 5-hour usage limit, finish your current task and pause. We'll continue in this same session after the reset.
  Don't rush, cut scope, compromise quality, or alter the original plan to finish within this usage window."
- "KEEP WORKING!!!!" This followed a pause over a usage meter that showed 100% with a reset time already in the past. Pause only for
  a reset that is still ahead.

Boundaries that still apply:

- Write only inside `browser-prototype/`, plus an appended Wave 2 section in `handoff.local/FROM_CLAUDE.md`.
- Never touch the Java `src/`, `README.md`, `.gitignore`, `FlatPack Empire.iml` or anything else from `v4-core-simulation`.
- No commits, merges or branch switches. Manny asked for the commit that contains this file; the rule applies again after it.
- `src/sim`, `src/commands`, `src/npc` and `src/scenarios` import no three, react, window or document and never call `Math.random()`.
- No real furniture brand or product names, and no `Hej!`. The mockup pictures show space, not style.
- Never make people disappear for a better frame time. Never teleport the player's body.
- If something has to give, protect the connected store, believable people and visible consequences first.

## Where the ten steps stand

| # | Step | State |
| ---: | --- | --- |
| 1 | New building drawn | Done |
| 2 | Light levels, seams, signs | Done, small leftovers under "Known faults" |
| 3 | Doors, escalators, lift, light switches | Done |
| 4 | New people and how they move | Done; a few film strips and the sign backs still open |
| 5 | Follow a shopper from car to car | **In progress.** Camera and traffic done; slip, receipt, tablet and tests are not |
| 6 | Hands-on work and visible decisions | Not started. The rules exist in the simulation; the interface does not |
| 7 | Quiet HUD, tablet, radio, sound | Not started. The HUD on screen is still Wave 1 |
| 8 | Tune speed, compare with Wave 1 | Not started |
| 9 | Play a Tuesday and the flood through | Not started |
| 10 | Tests, captures, report | Not started |

## Step 5: what is left

1. **Visit slip**, new file `src/ui/visit.ts`. It takes the place of `shopperCard` in `ui/card.ts` while you follow somebody. Paper and ink, no blur:
   - The person as an ink drawing (`ui/figure.ts` is written and not used yet: `person`, `luggage`, `car`), companions beside them, mood as the mouth.
   - Name, party, how they came, and their thought in quotes.
   - The route as pictograms from car to car: done solid, current ringed, future faint.
   - The shopping list with bin labels (`binLabel` in `sim/layout.ts`, `POIS[stop.place].bay`) and where each box came from (`storyOf(state, lot)` in `sim/inventory.ts`).
   - "Now" and "Next", and how far away they are once you are back in your own shoes.
   - When they drive off: a printed receipt of the visit with times, from `shopper.diary`. That diary is complete: came, in, look, trolley, eat, got,
     without, line, paid, gaveUp, returned, lost, helped, out, packed.
   - A simpler slip for staff: task, load, and the story of the pallet they are moving.
   - Check `style.css` first: `.person .card` rules exist and clash with the class `person` in `figure.ts`.
2. **"Follow (V)" button** on the shopper card. `hud.cards()` must not drop the followed person beyond `CARD_REACH` (6.5 m); `shopperCard.update` returns false when they are `seated`.
3. **The manager's own body**, standing where you left it while you follow somebody or use the tablet: an extra `Staff`-like record passed to `Crowd.update`, act `stand`, role `lead`.
4. **Tablet:** amber ring and name on the followed person, dotted line ahead from `walker.path` (x, y, z, via). Free keys for changing storey: `X`, or `PageUp`/`PageDown`.
5. **Icons** still missing in `ui/icons.ts`: car, bus, steps, sofa, fork, basket, till, stairs, lift, note.
6. **Sign backs are blank:** `up`, `way-street`, `way-back`, `zone-children`, `zone-wardrobes`, `way-landing`, `way-market`, `way-hall`, and the leaflet stand `catalogStand` in `render/trade.ts`.
   Signs hang through `hang(...)` in `render/wayfinding.ts` and are printed by `guide(...)` in `render/signs.ts`.
7. **Test with real key presses:** `V` on a person, `V` with nobody in view (next car in), `V` again (stop), walking away and `V` to rejoin, `Esc`, following staff, following from the tablet.
8. **Film** a forklift, a pallet jack, a turning flatbed, and somebody approaching from far down an aisle. None of these has been seen in motion.

## Steps 6 to 10

**6. Hands-on work and decisions.** `sim/hands.ts` already has the orders: `LEND_HAND, HELP_SHOPPER, TAKE_TILL, LEAVE_TILL, SCAN_ITEM, TAKE_PALLET, CHECK_PALLET, PUT_PALLET, HAND_OVER, SWITCH_LIGHT, CALL_LIFT, ANSWER, LEAN_ORDER`.
Still needed: something to point at and press for pallets on painted boxes, the tail of a trailer and drop spots; the feature desk trade-off made visible
(appeal 91% to 87% against 1.3 m to 3.8 m of turning space, 2.1 m needed; `sim/display.ts`, key `Q`); lunch staffing against the queue; Dana's promise as something you play.

**7. Quiet interface.** The direction, not yet built:
- On foot: no top bar. A small paper tag with day, clock and objective; tasks folded to one line (`T` opens); feed hidden (`F` opens, new events show as a slip for about 5 s);
  a small paper plan as the map; Margo only when she has something to say; pins only over people who are unhappy, wanted or waiting to talk.
- Tablet: a slim strip of numbers, one "Today" list instead of three, storeys as lift buttons. `ui/minimap.ts` builds `.storeys`, but `style.css` has no rule for it, so the labels run together.
- Remove "Run hero utterance" from `suggestions()` in `ui/radio.ts`. The brief asks for it by name.
- `audio/sound.ts`: the door and rain mix uses Wave 1 positions (x, z of `rig` against z 31), and the listener ignores storeys. Switches, doors and the lift have no sound.
- `ui/title.ts` `LOOKS` are Wave 1 camera positions. `ui/menu.ts` `KEYS` lacks `V`. `radial.ts`, `forms.ts` and `pages.ts` still look like Wave 1.

**8. Speed.** This is the same PC as the Wave 1 figures if the RTX 4060 is in it, so measuring on Linux gives a like-for-like comparison.
Trim first: `gondola` (231k triangles for 10) and `plantTable` (112k for 5) in `render/trade.ts`; the building is about 1.3 million before people, stock and trees.

**9. Play-through.** A Tuesday to closing and the flood, with real controls. Trace a delivery to a sale. Show what moving the desk does. Check radio undo (`Z`), clarification, and confirming a promise.

**10. Evidence.** `scripts/capture.mjs` still has Wave 1 coordinates and shot list. Its browser path and `gl-egl` flag are made for Linux. Put new pictures in `.qa-screenshots/wave2/`.
Remove `scripts/_proof.mjs` and `.qa-screenshots/proof/` before Wave 2 ships. What the report has to contain is listed at the end of `START_WAVE_2.md`.

## Known faults

**People and cars**
- **People still walk through moving cars**, about 350 pairs of a person and a car a day (about 530 before they took turns). Mostly at corners, because a driver looks straight ahead.
  A better version was tried and taken out. It put pedestrians on the same one-line coordinate as the cars: 31 pairs in five days, but somebody got stuck for good, and a later variant no longer finished ninety days.
  What it taught: whoever is on the road must never wait for a car, only people still on the kerb may; and a standing car's body needs different treatment from the road ahead of a moving one.
- Two people can stand in the same spot on the escalator. Nothing keeps a gap there.
- The follow camera starts too close to people on the escalator down (`rig.arm` about 0.16) and then recovers.
- A child stands with knees wide apart beside a car being loaded. Tiny pale slivers in the armpits of puffer jackets.

**Building**
- The landing upstairs is dark at dusk. Ring marks on the brown panel between the escalator and the stair. Ink specks above the dock numbers in the yard.
- Office and staff rooms look large and empty. No ferry on the water.

**Words**
- `npc/margo.ts:143` calls Kovacs "He" and should not. The lunch question rarely comes up on a Tuesday.

**Never looked at in a picture:** the flood in the new store, the office, the exit hall, the warehouse racks close up, the inside of the lift, a vest close up.

## How it works now

**One frame** (`app/game.ts`, `frame`): session, lift cabin, tail, camera, veil, light, props, crowd, ways, effects, guide, overlay, stage. `props.begin()` comes before the crowd and `props.end()` after it.

**Following.** `app/tail.ts` keeps hold of one person, also in a car or on the bus. `render/camera.ts` picks the angle from 19 directions, two heights and two distances, using `app/sight.ts` (walls, racks, lamps, cars)
and the people nearby. If the person is on another storey or more than 7 m away it cuts through a sheet of paper (`uVeil` in `render/post.ts`). Your body stays where it stood; the first step you take brings you back to it.

**Traffic** (`sim/arrivals.ts`). Everything bound for a lane sits on one line running west: up the road, along the lane, out to the road. Keeping a distance is a subtraction (`along`, `room`),
so cars cannot wait for each other in a circle. `mayBack` decides when a bay may empty, and after `COURTESY` minutes the lane lets that car out. Cars and people take turns, three minutes each (`carsFirst`, `claims`, `mindTheCar`).
An earlier version probed for free space in two dimensions and jammed; do not go back to it.

**People** (`src/render/`). `sculpt` and `tailor` model the clothes, `anatomy` has the 25 bones, `rig` solves arms and legs, `gait` plants the feet, `acting` and `directing` say what they do, `needlework` draws faces and knitting in the shader,
`track` keeps the line they walked, `rolling` and `handheld` are what they push and carry. `crowd.ts` puts it together. Figures are keyed by staff id, `s<id>` for shoppers, `s<id>.<k>` for companions.

**Light.** At most 255 lamps, because the lookup is RGBA8UI (about 214 now), and 8 per square metre and storey. A lamp lights only its own storey; `between(...)` in `fixtures.ts` makes one that belongs to both, for stairwells.

**Ink.** Every opaque thing writes a stroke number into alpha and the post pass draws the outline from it. Transparent effects must leave alpha alone.

**Debugging.** `window.__fpe` has `game, stage, world, session, hud, sound, U, run(seconds, step), hold(on)`. URL: `?scenario=`, `?start`, `?layout=tucked`, `?quality=low|medium|high`.

## Decisions to keep, and to explain in the report

- One tick is one game minute and lasts **1.8 s** (`TICK_SECONDS`), not 0.75. At 0.75 people had to skate.
- Stairs are climbed at half pace (`STAIR_PACE` 0.5). In the till queue the trolley stands in front of its owner. Cars keep distance and take turns with people.
- No decorative stock that looks countable. Stock, pallets and trolleys are drawn one for one from the simulation.
- The rota pays for three tills, four after 16:00. The day-one promise: Dana asks at 15:20 to leave early, sits on Checkout 6 from 16:32, is due off at 17:00, and it is broken at 17:25.
- The protected-file check compares with the merge base: `git diff 9a4724d -- src README.md .gitignore 'FlatPack Empire.iml'`. Comparing with `origin/v4-core-simulation` shows changes only because that branch moved on (`2548cf1`).

## Numbers

Measured on Windows on 25 December (i5-13600KF, RTX 4060, Direct3D 11), after the last code change:

| Check | Result |
| --- | --- |
| `npm run typecheck` | Clean, both configurations |
| `npm test` | 19 of 19, 41 s |
| `npm run build` | Passes |
| Protected files against `9a4724d` | 0 lines changed |
| Browser, following shoppers at ten moments | No console errors or warnings |
| Page load | 4 to 17 s, depending on what else the PC was doing |
| Cars overlapping, 5 days | 0 pairs (399 in two days before the rewrite) |
| Waiting in the car park, 5 days | 95% under 11 minutes, longest 52 |
| Drivers on Tuesday | 299 home, all in their own car with their own shopping |
| Same seed twice, 90 days | Identical state |

**Two things to settle:**

- **Ninety days took 9.1 to 15.3 s; the contract (G0) is 10 s.** The PC was in use and the last commit swung between 5.5 and 13.2 s in alternating runs, so only the comparison means anything: the new code was slower every time, by 11 to 67%.
  Measure again on a quiet machine. No single hotspot: routing (`sendTo`) is about 28% and traffic about 9%.
- **Doing nothing for ninety days ends at $199,177** against $300,000 owed; the last commit ends at $221,482 with the same seed. Visitors are down 0.9% and takings 2.3%. Queue spacing and traffic both changed; which one did it was not separated.

No Wave 2 frame times exist. The Wave 1 table to compare with is at the end of `RESUME_CHECKPOINT.md`.

## Tools

In `scripts/dev/`, written for this handoff from the scripts used on Windows. The browser ones have run on Windows only; on Linux set `CHROMIUM` if no browser is found.

| Command | What it does |
| --- | --- |
| `node scripts/dev/traffic.ts [days]` | Overlapping cars, people inside cars, waiting times, right car and right shopping |
| `node scripts/dev/ninety.ts` | Ninety days twice: speed, same ending, balance |
| `node scripts/dev/follow.mjs visit <tag> [minute]` | One person from gate to gate in up to 40 pictures (dev server needed) |
| `node scripts/dev/follow.mjs stages <tag> [minute] [ride,up,…]` | Somebody at each of 17 moments |
| `node scripts/dev/sheet.mjs <out> <columns> <width> <shot…>` | Contact sheet of those pictures |
| `node scripts/plan.ts <folder>` | Draws both floors, lists clashes and unreachable places |

`scripts/dev/page.mjs` is the helper behind them: `start`, `studio`, `shot`, `look`, `stand` and `strip` (a film strip of one person walking). Pictures go to `.qa-screenshots/dev/`.

## Traps

- `scripts/dev/*` and `scripts/plan.ts` are outside `tsconfig.json`, so `npm run typecheck` does not see them.
- Headless runs in the browser and in Node differ for the same seed, because `studio` switches every light on.
- For a car still queueing up the road `run` is negative. Treating that as "reversing" once made a queue 260 m long.
- Whoever stops exactly at a line needs a hair of tolerance, or they count as being in the way for ever.
- In shaders, no texture read with automatic mip level inside a loop: use `textureLod` or the `AT()` macro. Direct3D refuses it.
- Line endings are LF in the repository. A Windows checkout may show CRLF.
