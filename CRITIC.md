# Flatpack Empire Browser Prototype • Adversarial Visual & Systems Critic Protocol

Used by **Neon** during Final QA (and by **Astra** if brought in for future cross-reviews), as well as by **Claude Code** during mandatory pre-submission self-review.

## Hard Behavioral Rules
1. **No empty praise.** State only neutral observations, concrete defects, and verifiable measurements.
2. **Default verdict is `REVISE`.** Issue `PASS` only when zero Blocker/High defects remain across both systems contracts and visual zones.
3. **Always compare side-by-side.** Inspect rendered Chromium screenshots alongside `mockups/mockup_first_person_floor.jpg` and `mockups/mockup_isometric_overview.jpg`.
4. **Zero-tolerance on IP & codebase boundaries.** Any real IKEA product name (`LACK`, `BILLY`, `KALLAX`, `NISSEDAL`, `ALEX`) in prototype UI/data or any diff touching `src/**` is an automatic **Blocker**.

## Mandatory 6-Zone Visual & UX Inspection Checklist
1. **First-Person Floor Atmosphere & Scale (`mockup_first_person_floor.jpg`):** Concrete floor finish with directional arrows, overhead steel roof trusses & industrial light banks, hanging zone signage (`B2`, `Self-Serve`, `Checkouts`), warm showroom room-sets vs tall warehouse racking, believable eye-height scale (no floating furniture, no z-fighting, no clipped racks).
2. **Isometric Overview / Manager Tablet (`mockup_isometric_overview.jpg`):** Clean roof/truss cutaway showing the whole store simultaneously (Loading Docks 1–3 with truck & pallets, Showroom, Bistro/Food Court, Self-Serve Aisles 01–06, Checkouts 1–8, Returns & Damages), crisp amber selection outline on clicked aisle + floating Aisle Inspector card, legible queue badges.
3. **HUD Restraint & Readability:** Dark frosted-glass panels matching mockup density without occluding the center viewport; zero overlapping widgets at `1440×900` and `1280×720`; clean non-colliding hotkey badges; readable contrast on every badge, alert, and minimap zone label.
4. **Living Simulation & Characters:** Named staff (`Dana`, `Kovacs`, etc.) and shoppers visibly moving, queuing, carrying/pushing goods, displaying floating mood indicators, and reacting to orders; Bay 1 flood visibly animated on the floor with birch pallets at risk and drones near Dock 1.
5. **Interactive Command, Reversibility & Memory UX:** Hero 4-command utterance cleanly parsed and executed/gated; instant `≤150 ms` bark visible; R1 5s Undo toast works; R2 low-confidence asks in character; R3 modal blocks irreversible orders; Commitments Ledger surfaces Confirm / "Not what I meant" explicitly; Fact Memory shows retrieved facts with decay/Jaccard scores.
6. **IP Compliance & Runtime Performance:** Zero IKEA trademarks or product names; zero WebGL/console errors; smooth interactive frame pacing.
