# Flatpack Empire browser prototype: report

**Status:** finished and playable. It builds cleanly and nothing is committed.

## 1. What is there

- **One live store, two views.** You walk the floor in first person. `Tab` lifts the camera through the roof into the isometric tablet view of the same running store.
- **The Bay 1 flood, Day 54.** Falling water and a spreading pool, birch on the low racks, Pallas drones filming the docks, Kovacs on the radio, MARGO in your ear, a queue at checkout 4 and a truck at Dock 2. It ends with an incident report that says what it cost and what went wrong first.
- **Orders in plain words.** One sentence can hold several orders. Small ones can be undone for a few seconds, unclear or contradictory ones get a question, and irreversible ones need your signature on a form.
- **People who remember.** Dana will not call the shelves "eco-treated" and says why, with the day it happened. A promise only counts once you confirm it, and then it comes due.
- **A full day, and a night.** At ten the doors close and the day's figures arrive on paper. Skip to morning, or open the night shift: ceiling lights off, showroom lamps on, guests with paper lanterns.
- **The look.** Dark frosted glass is what the store tells you; cream paper is what someone will hold you to. Warm birch rooms sit inside a cool steel hall, with indoor birch trees, a Market Hall and a hex key 18 metres long painted behind the tills. Models, textures, signs and badge photos are all generated in code.
- **Sound.** Fans, crowd, water, rain, drones, tills, chimes, footsteps, store music and wordless voices, all synthesised. It starts on the first click.
- **A second scenario, Day 1:** $18,500 in the till and $300,000 owed.

## 2. Run it

```bash
cd /home/chi/IdeaProjects/FlatPackEmpire/.worktrees/browser-proto/browser-prototype && npm run dev
```

Open http://localhost:5173. Add `?quality=low` if it runs slowly.

**60-second tour** (played through with real clicks and key presses)

1. Choose **Bay 1 Flood**. Walk with WASD, look with the mouse.
2. Click **Run hero utterance**. Three orders go out and Dana refuses the fourth. `Z` within five seconds takes back the birch move.
3. Click **Promise Dana her hours back**, then `Y` or `N` on the paper note.
4. Follow the orange wrench pin round the desk to the red wheel by the exit sign. Hold `E` to shut the water.
5. Press `Tab`. Click an aisle, a person or a dock; `M` opens the ledger.
6. Press `R` for the order wheel, or `/` to type your own order.

With more time: press `3` for 4× speed until ten o'clock, then choose **Open the night shift** on the day sheet.

## 3. Checks

| Check | Result |
|---|---|
| `npm run build` (includes both type checks) | passes, 0 errors |
| `npm test` | 2 files, 19 of 19 tests pass |
| `npm run qa:shots` on the built game | 18 pictures, 0 console errors or warnings |
| Same seed, 5,760 ticks, run twice | identical |
| Day 1 scenario run to its end, no rendering | 129,360 ticks in 1.1 s |
| Frame time at 1920×1080, five spots, both views, day and night | typically 6 to 9 ms, 95% under 12 ms |
| Real brand names in `src`, `tests`, `scripts` | 0 |
| `git diff v4-core-simulation -- src/` | empty |
| Tracked files changed | 0; all 98 new files are in `browser-prototype/` |

Frame times were taken on this machine in headless Chromium while other programs were also using the graphics card.

Pictures are in `browser-prototype/.qa-screenshots/`, numbered `00_title` to `17_iso_night_shift`. The best five to open first: `01_fp_bay1_flood`, `04_iso_overview`, `11_fp_birches`, `12_fp_checkouts` and `16_fp_night_shift`.

## 4. Not verified

- **Nobody has listened to the sound.** Levels were measured in the running game and nothing clips, but it needs a pair of ears.
- **Voice orders have not been tried with a real microphone.** Typing the same words works.
- **Only Chromium was tested.** The layout was checked from 1024 to 1920 pixels wide.

## 5. Compared with the mockups

Both views follow the mockups' layout. The differences are in style: people are low-poly figures rather than photoreal, the hall is brighter, and the first view opens at Bay 1.

## 6. Choices to know about

- **What is simulated:** dialogue is written lines chosen by rules, not a language model. Voice orders use the browser's own speech recognition where it exists, and the signal slider stands in for how well it heard you.
- **Where the brief and the design bible differ:** Pallas drones are violet with crimson beams. MARGO's personality shifts with your decisions, but only between days. The full store and both scenarios were built rather than the smallest slice first, and the tablet view was kept alongside eye level.
- **One renamed finish:** "Oak / Matte Onyx", so that a search for brand names comes back empty.
