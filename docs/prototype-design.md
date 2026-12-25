# Flatpack Empire (chIKEA-2071) Browser Prototype • Visual & Experience Design Spec

Visual targets are stored in `mockups/`:
- **`mockups/mockup_first_person_floor.jpg`** — Primary gameplay view (**First-Person Floor Manager**)
- **`mockups/mockup_isometric_overview.jpg`** — Secondary tactical view (**Live 3D Isometric Manager Tablet**, toggled with `Tab`)

Open and inspect BOTH mockup images directly before designing the 3D scene and HUD!

---

## 1. Visual Craft Target (Opus 5.6 Limit-Test Standard)

This prototype is explicitly a **limit test** of what a single browser Three.js + TypeScript build can achieve without Unreal Engine installed. Do NOT ship grey boxes on a flat plane. Aim for high-craft procedural architectural realism inspired directly by both mockups:

### 1.1 Store Floorplan (Unified 3D World Serving Both Cameras)
Build one cohesive, navigable superstore (`~84 m × 64 m`, scaled for brisk 15–20s floor traversal while feeling genuinely monumental) containing every zone from both mockups & Java `ZoneType`:
1. **Showroom (`B1 / B2` — Living Rooms, Storage, Workspaces):** Warm recessed architectural alcoves with painted sage/slate/warm-white partition walls, birch shelving, modular sofas, coffee tables, pendant lamps, potted plants, rugs, and crisp wooden display decks contrasting against polished concrete walkways.
2. **Main Concourse & Floor Wayfinding:** Polished concrete floor (subtle procedural roughness/tile sheen texture, NOT flat solid grey) with large crisp circular directional floor arrow decals (`↑`, `↔`), lane striping, and suspended overhead dark-slate/cobalt-accent directional signage (`B2 ↑ Living rooms / Storage / Workspaces`, `Self-serve furniture area`, `Checkouts →`, `Loading Dock`).
3. **Self-Serve Warehouse (`Aisles 01–06`, `Bay 1`, `Bay 2`):** Tall industrial pallet racking (`6.5 m` high, steel uprights + amber/orange safety beams + multi-tier stocked flatpack cardboard boxes & strapped birch timber pallets, aisle number placards `01`–`06`), electric forklifts & pallet jacks parked/moving in lanes, and **Bay 1 flood zone** (animated translucent water puddle with ripple/specular sheen, wet floor darkening, safety cones, and at-risk lower-rack birch pallets).
4. **Checkout Concourse (`Lanes 1–8`):** Overhead numbered lane beacons (`1`–`8`), belt counters, staffed cashiers, shoppers queuing in FIFO lines with shopping carts/flatbed trolleys, dynamic floating red `Long queue` badge when wait > threshold.
5. **Loading Docks (`Docks 1–3`) & Exterior Apron:** Roll-up bay doors (`1`, `2`, `3`), articulated semi-trailer docked at Dock 2 with open rear doors, staged unloading pallets, exterior asphalt parking lot, crosswalk, store entrance canopy (`Flatpack Empire · Entrance`), and in the **Bay 1 Flood Slice**, two hovering **Pallas recon drones** with subtle crimson scanning beams outside Dock 1!
6. **Returns & Damages Bay + Åsland Bistro (Food Court) + Manager Office:** Distinct architectural corners matching Mockup 1's cutaway layout, visibly labeled and populated.
7. **Industrial Ceiling & Cutaway System:** Open-web steel roof trusses, HVAC ducting, and warm-neutral linear LED light banks visible in **First-Person** mode, smoothly fading/hiding automatically when toggling to **Isometric Manager Tablet** mode so the entire store opens up like Mockup 1!

### 1.2 Palette & Lighting (IP-Safe Nordic Industrial)
- **Strict IP Safety:** Replace IKEA's trademarked royal-blue + bright-yellow signage with **Nordic Deep Slate (`#1E2B3A`) + Industrial Cobalt/Steel Teal (`#2B5B84`) + Safety Amber (`#E5A024`) + Warm Birch (`#D8B98E`) + Sage Green (`#6E8474`)** architectural tones.
- **Lighting:** Warm showroom spotlights + crisp neutral-white warehouse bay light pools + subtle baked/contact shadow discs under racks, furniture, trucks, and characters + ACESFilmic tone mapping for rich industrial depth.
- **Characters:** Stylized articulated 3D figures (distinct proportions, head, torso, limbs with smooth walk-cycle animation, staff uniforms vs varied shopper outfits, shopping carts/flatbed trolleys with flatpack boxes) + crisp floating billboarded **mood icons** (green happy / amber neutral / red angry) and subtle nameplates for named staff (`Dana`, `Kovacs`, `Soren`, `Priya`, `Linus`, `Maren`).

---

## 2. Dual HUD Architecture

### 2.1 First-Person Floor HUD (`mockup_first_person_floor.jpg` layout)
- **Top Bar:** Brand mark + `Flatpack Empire · Åsland Superstore` | Clock & Day (`11:42 AM · Day 54`) | Cash + daily delta | Store Rating % | Staff on Duty (`34 / 42`) | Current Objective | Speed Controls (`⏸ 1x 2x 4x`) | `[Tab] Tablet View` pill | Scenario switcher (`Bay 1 Flood` / `Day 1 Shift`).
- **Top-Left Panel (`[T]` Tasks):** Live task checklist with gold/amber progress rings (`Evacuate Bay 1`, `Move birch to upper racks`, `Clear checkout backup`, `Unload truck at Dock 2`, etc.).
- **Bottom-Left Panel (`[F]` Event Feed):** Scrolling real-time feed with color-coded icons & relative timestamps (`Bay 1 water breach`, `Pallas drone near Dock 1`, `Stockout: SHELF-70`, `Checkout 4 backup`).
- **Center Context Prompts:**
  - Floating `[E] Talk to Dana` / `[E] Inspect Bay 1` prompt when looking near an NPC or interactive station.
  - **MARGO Comm Bar** (glitched/corporate/crew-patched badge + terse live commentary).
  - **Command / Utterance Bar** (`/`): text input + 1-click **"Run Hero Utterance"** button (in Bay 1 slice) + **Voice Mic** button (Web Speech API) + **Confidence Slider (`p`)** + **Tone (`Calm`/`Firm`)** pill.
  - **Action Toasts:** R1 5-second `[Z] Undo` countdown bar; Commitments Ledger prompt (`Dana heard: hours restored by Friday` → `[Confirm]` / `[Not what I meant]`); instant NPC bark bubble (`≤150 ms`).
- **Right Panel (Contextual Inspector):** Appears cleanly when targeting/interacting with a Customer or Named Staff: Name, Role, Mood % badge, Needs/Active Task, Thought bubble, **Retrieved Fact Memory (top 5 with score & day)**, and quick-order buttons.
- **Bottom-Right:** Live **Zone-Colored 2D Minimap** (`SHOWROOM`, `SELF-SERVE`, `WAREHOUSE`, `CHECKOUTS`, `RETURNS`, `BISTRO`, `LOADING DOCK`) with live player directional cone, staff/shopper dots, and flashing red incident markers.

### 2.2 Isometric Manager Tablet HUD (`mockup_isometric_overview.jpg` layout)
Triggered smoothly by `Tab` (or top-bar toggle):
- **Top Bar:** Same live sim header + Reputation stars/3-axis summary (`Commercial / People / Quality`) + Debt Clock remaining (`$300,000 · Day 54/90`).
- **Left Sidebar:** **Alerts** (severity-colored cards with minutes elapsed) + **Active Tasks** with percentage progress bars.
- **Bottom-Left:** **Delivery in Progress** card (Dock 2 receiving, LIFO pallet stack progress `19 / 27 pallets`, damaged pallet count, scheduled trucks at Dock 1 & 3).
- **In-World Floating Aisle Inspector:** Clicking any aisle (`01–06`, `Bay 1`, `Bay 2`) highlights the 3D rack in crisp amber outline and opens a floating glass card showing SKU, Stock %, Sales Today, Price, and direct buttons (`Restock`, `Adjust Price -20%`, `Inspect`).
- **Bottom-Center Dock:** Compact glass tab bar (`Floor [Tab]`, `Staff & Memory`, `Logistics`, `Finances & Debt`, `Director & MARGO`, `Night Shift`, `Radial [R]`).
- **Bottom-Right:** **Store Overview Card** with mini floorplan + live KPIs (`Sales Today`, `7-Day Sales`, `Profit`, `Visitors Today`, `Conversion Rate`, `Debt Remaining`) + `Open Ledger [M]` button.

---

## 3. Playable Scenarios Included Out of the Box

1. **Scenario A (Default Boot): `Bay 1 Flood Slice` — Day 54, 11:42 AM (Spec §11)**
   - Drops Manny right on the store floor looking toward Bay 1 & Aisle B2 with the flood active, birch pallets at risk on lower racks, Pallas drones near Dock 1, Checkout 4 backing up, Dock 2 receiving pallets, and Dana standing nearby holding her Day 41 hours-cut grudge in fact memory.
   - Includes a non-intrusive 1-click **"Test Hero Utterance"** chip on the Command Bar AND a **"Promise Hours Restored"** quick-test button so every rev 2 mechanic (4-command multi-intent, R1 undo, R2 threshold/clarification, R2 deceptive claim vs loyalty, R3 modal, Commitments Ledger confirmation, Fact Memory decay/Jaccard retrieval) can be exercised immediately!
2. **Scenario B: `Day 1 Shift Sandbox` — Day 1, 08:00 AM**
   - Fresh store opening at `$300,000` debt, clean shelves, full day/night shift cycle, optional 22:00 Night Shift Shadow Catalog gamble, Director tension curve, and multi-day progression.
