# Flatpack Empire (chIKEA-2071) Browser Prototype • Hard Engineering Contracts

This document locks the non-negotiable architectural boundaries, formulas, command schemas, failure modes, and verification gates for `browser-prototype/`. All rules trace directly to `docs/spec-rev2.md`.

---

## 1. Hard Separation of Concerns (ADR-1)

```text
browser-prototype/
├── src/
│   ├── sim/          # PURE TypeScript headless engine — ZERO Three.js, React, DOM, window, or Math.random()!
│   ├── commands/     # Command language, multi-intent parser, reversibility gate, conflict detector, fuzzable pipeline
│   ├── npc/          # Named NPC state, deterministic fact memory, commitments ledger, MARGO persona templates
│   ├── scenarios/    # Scenario seeds: Bay 1 Flood Slice (Day 54, 11:42) & Day 1 Åsland Shift
│   ├── render/       # Three.js WebGL 3D world, dual camera rig (FP + Isometric cutaway), procedural props, characters, flood VFX
│   ├── ui/           # HUD overlays (FP HUD, Isometric Tablet HUD, Minimap, Command Bar, Radial, Inspector, Ledgers)
│   └── main.ts       # Glue layer: reads immutable SimSnapshot -> updates renderer & UI; forwards UI/voice inputs -> CommandGate
└── tests/            # Vitest suites proving G0, economy, NPC memory, command parsing, reversibility, and failure modes
```

**Hard Rule:** Any file inside `src/sim/`, `src/commands/`, `src/npc/`, or `src/scenarios/` MUST NOT import `three`, `react`, `window`, `document`, or call `Math.random()`. All randomness MUST flow through a seeded `SimRandom` instance stored inside simulation state so replays are bit-for-bit identical.

---

## 2. Time Model & Tick Contract (Spec §2)

- **1 tick = 1 in-game minute.** 1 day = `1,440` ticks. 90-day run = `129,600` ticks.
- **24-hour schedule:**
  - `04:00–08:00` (`240` min): **CLOSED_RESTOCK** — `DeliveryManager` lands scheduled trucks, LIFO unload runs, restocking occurs. In real-time play, players can fast-forward closed hours to `08:00` (or next event).
  - `08:00–22:00` (`840` min): **DAY_SHIFT** — Shoppers spawn, browse, queue, check out; Director ticks hourly.
  - `22:00–04:00` (`360` min): **NIGHT_SHIFT** (if opened by player via R3/shift decision) or **CLOSED_SKIP** (fast-forwards to `04:00`).
- **Real-time pacing:** `1x` = `0.75 s` per in-game minute (configurable speed multipliers: `0x` paused, `1x`, `2x`, `4x`, plus `Skip to 08:00` during closed windows).
- **Fixed v4 tick call order (strictly preserved):**
  `clock → systems (deliveries, stock, staff tasks, shoppers, checkouts) → economy → events (Director + validated commands) → state snapshot → win/loss check`.
- **Headless Performance Contract (G0):** A full `129,600`-tick headless run in Vitest/Node MUST complete in **≤ 10 seconds** (target `< 2 s`) with zero NaN, stock `>= 0` everywhere, and identical state hash across repeated replays of the same seed + command log.

---

## 3. Economy, Logistics & Debt Clock Formulas (Spec §3 + Java v4 Fidelity)

Implement these exact formulas in `src/sim/economy.ts` (all parameters grouped in one auditable config table):

1. **Daily Visitors:**
   `V_d = B * w_d * m(R) * (1 - pi_d) * eps_d`
   - `B = 500` base shoppers/day, weekday factor `w_d`, reputation multiplier `m(R)`, Pallas pressure `pi_d ∈ [0, 0.5]` (`0` in Act I, up to `0.35` in Act II), seeded lognormal noise `eps_d`.
2. **Tier 1 Shopper Purchase Utility:**
   `p_buy = sigmoid(beta_0 + beta_q * q - beta_p * (price / ref - 1) - beta_w * wait)`
   - Where `sigmoid(x) = 1 / (1 + exp(-x))`, `q` is quality/on-shelf availability, `price / ref` is SKU price ratio, and `wait` is checkout wait time.
3. **Daily Cash & Debt Accounting:**
   `C_{d+1} = C_d + Rev_d - COGS_d - Wages_d - Fixed_d - I_d + N_d`
   - Starting debt `D_0 = $300,000`, weekly interest `0.5%`, gross margin `60%` baseline, `42` staff @ `$24/h` × `8 h` shifts (`$8,064/day`), fixed costs `$1,000/day`, mean basket `~$85`. Full debt due Day 90.
4. **Night Shift Shadow Catalog & Raid Risk:**
   `H_{n+1} = lambda * H_n + S_n / k` (`lambda = 0.8`), `p_raid = sigmoid((H_n - H_star) / s)`.
   - Raid seizes shadow stock, levies fine, increases Pallas pressure/leverage.
5. **Java v4 Logistics Fidelity (referencing `src/logistics/` & `src/structures/`):**
   - `DeliveryTruck` unloads pallets **LIFO** (last-in, first-out stack) over a tick work-budget (not instantaneous teleportation).
   - Per-pallet damage check routes damaged stock into a **separate `DamagesStore`** (never mixed into sellable inventory!).
   - `CheckoutLane` uses **FIFO** queues (`1–8` lanes) with per-lane queue length driving wait time and `Long queue` alerts.

---

## 4. Player Vector, Reputation & Endings (Spec §4)

- **Player Vector `P`** (6 dimensions in `[-1, 1]`: `priceAggression`, `wageGenerosity`, `qualityStandard`, `riskTolerance`, `automationBias`, `staffEmpathy`):
  - Every player decision emits a `DecisionRecord` with signed `x` vector from one auditable table.
  - EMA update: `P <- (1 - alpha) * P + alpha * x`, `alpha = 0.05`.
  - Read by **Director** and **MARGO persona drift** ONLY — never directly by endings (ADR-7).
- **Reputation `R`** (3 axes in `[0, 1]`: `commercial`, `people`, `quality`):
  - Daily EMA (`gamma = 0.1`) of measured outcomes:
    - `commercial`: net margin & on-shelf availability vs target.
    - `people`: mean staff morale, retention/turnover, confirmed promises kept vs broken.
    - `quality`: return/defect rate, shopper satisfaction, discovered deceptive claims penalty.
- **Endings (evaluated Day 90 or bankruptcy, top row first):**
  1. **Bankruptcy:** Debt unpaid on Day 90, OR cash `< 0` for 7 consecutive days.
  2. **Tri-Axis (Hidden):** All three reputation axes `>= 0.70`.
  3. **Dominant Axis:** Top axis leads second by `>= 0.10` (`Commercial`, `People`, or `Quality` ending).
  4. **Holdout:** Survived without triggering above — store endures, Ilse's directive stays sealed, MARGO stays half-broken.

---

## 5. Director, Story Spine & MARGO (Spec §5)

- **Tension `T ∈ [0, 100]`:** Open incidents add weight; decays hourly toward sawtooth target curve `T*_t` (2–3 day buildup, event peak, relief day).
- **Hourly Seeded Event Selection:**
  `w_e = b_e * fit_e(P, R) * pace_e(T, T*_t) * cool_e(t)`
  - Every draw uses `SimRandom` and writes an immutable entry to the replay event log.
- **Story Spine Beats (data-driven JSON/TS table with preconditions & engine effects):**
  - `MARGO_FRAGMENT_1` (Act I, Day >= 3, full day with 0 stockouts)
  - `THE_OFFER` (Act II, Day 31 — Pallas buyout, R3 decision)
  - `SUPPLIER_SQUEEZE` (Act II — if buyout refused, birch cost ×1.3 for 10 days)
  - `STAFF_CONFRONTATION` (Act II — `automationBias > 0.3` or hours cut >= 2; Dana-led meeting, walkout risk)
  - `THE_DIRECTIVE` (Act III, Day 61 — final partition opens, ending progress visible)
- **MARGO Personas:** `GLITCHED`, `CORPORATE`, `CREW_PATCHED` — switched deterministically from `P`, authoring crisp in-character HUD commentary via template sets.

---

## 6. Named NPCs, Fact Memory & Commitments Ledger (Spec §6)

- **Named Roster (minimum 6 named staff + named shoppers on the floor, scaling cleanly to 42 total staff):**
  - Core named staff: **Dana** (Floor Lead, Showroom/Pricing), **Kovacs** (Warehouse & Dock Lead), **Soren** (Checkout Supervisor), **Priya** (Inventory Specialist), **Linus** (Forklift / Receiving), **Maren** (Returns & Damages).
  - Named sample shoppers (e.g., **Martin E.**, **Astrid K.**, **Nolan B.**, etc.) with active `needs`, `mood (0–100%)`, and live `thought` string matching Mockup 2's Customer Inspector.
- **Engine-Owned NPC State:** `morale`, `fatigue`, `loyalty`, `wage`, `stress`, `skill` (`0..1`), plus active task and physical 3D store coordinates. Mood changes from any conversation clamped to `±0.10`.
- **Deterministic Fact Memory Retrieval:**
  `score(f) = s_f * exp(-lambda * (d_now - d_f)) * J(tags_f, tags_ctx)`
  - `lambda = 0.02` per day (half-life ≈ 35 days), `J` = Jaccard overlap `|A ∩ B| / |A ∪ B|` (0 if both empty).
  - Top 5 facts returned deterministically, surfaced in the NPC Inspector and referenced in dialogue.
  - **Faithfulness Guard:** Template/dialogue resolver validates that every referenced event/day exists in the top-5 retrieved facts; falls back to neutral template on mismatch.
- **Commitments Ledger (ADR-5 — No Silent Contracts):**
  - Any utterance containing a promise (e.g., *"I'll restore your hours by Friday"*, *"bonus after the flood"*) flags a pending commitment in HUD:
    `Dana heard: hours restored by Friday` with `[Confirm]` and `[Not what I meant]`.
  - **ONLY confirmed commitments bind.** Keeping a confirmed promise boosts `People` rep & loyalty; breaking it creates a high-salience grudge fact (`s_f >= 0.9`).

---

## 7. Command Language, Multi-Intent Parser, Reversibility & Failure Modes (Spec §§7 & 9)

### 7.1 Parity Across 3 Front-Ends (ADR-3)
Every game order resolves to the exact same `ParsedCommand` objects feeding `CommandGate -> CommandDispatcher`:
1. **Typed Command / Utterance Bar** (`/` or `Enter`, supports both natural language AND structured console syntax like `price SHELF-70 0.8` or `evacuate bay1`).
2. **Radial Quick-Order Menu (`R`) + Direct UI Buttons** (Aisle Inspector, Staff Inspector, Dock Panel, Tone selector: `Calm` / `Firm`).
3. **Optional Browser Voice Input (Web Speech API)** with graceful offline availability detection + an interactive **Simulated Confidence Slider (`0.30–1.00`)** so Manny can test R1/R2/R3 confidence gating directly without needing a live ASR model!

### 7.2 Multi-Intent Parsing Contract (Up to 4 Commands per Utterance)
Must parse the exact Rev 2 hero utterance cleanly into **4 structured commands**:
> *"Kovacs, abandon Bay 1, move birch to upper racks! Dana, slash SHELF-70s by 20%... tell them it's eco-treated"*

| # | `addressee` | `intent` | `slots` | `reversibility` |
|---|---|---|---|---|
| 1 | `Kovacs` | `EVACUATE_ZONE` | `{ zone: "BAY_1" }` | `R2` |
| 2 | `Kovacs` | `MOVE_INVENTORY` | `{ category: "birch", target: "upper_racks" }` | `R1` |
| 3 | `Dana` | `UPDATE_PRICE` | `{ sku: "SHELF-70", multiplier: 0.8 }` | `R2` |
| 4 | `Dana` | `INSTRUCT_CLAIM` | `{ claim: "eco-treated", deceptionScore: number }` | `R2` |

`INSTRUCT_CLAIM` MUST be systemic: Dana's compliance checks her `loyalty` (reduced by active grudges like Day 41 hours cut) vs `deceptionScore`; if executed and later discovered by shoppers, it penalizes `Quality` reputation and logs a fact!

### 7.3 Cost-Based Reversibility Gate (ADR-6)
Threshold formula: `p > 1 - C_ask / C_wrong` (`C_ask = 1`):
- **`R0` (Conversational):** Small talk, reassurance → Always execute (no state mutation beyond clamped mood).
- **`R1` (Cheap & Undoable, `C_wrong = 2`, threshold `p > 0.50`):** Move stock, assign restock/clean/checkout role → Execute + surface **5-second Undo toast (`[Z] Undo`)** that cleanly reverts the state change.
- **`R2` (Costly, `C_wrong = 10`, threshold `p > 0.90`):** Price change, overtime, evacuation, deceptive claim → Execute if `p > 0.90`; if `p <= 0.90`, DO NOT execute — NPC asks **in character** naming the unclear slot (e.g., *"Which shelf are we cutting, boss?"*) with quick-confirm chips.
- **`R3` (Irreversible):** Fire staff, accept Pallas buyout, open/execute Shadow Catalog sale → **ALWAYS require explicit UI confirmation modal**, even at `p = 1.00`.

### 7.4 Mandatory Failure-Mode Unit Tests (Spec §9)
Every single failure mode MUST have an explicit automated Vitest test:
1. Low-confidence `R2` (`p = 0.72 <= 0.90`) → blocked, in-character clarification with missing/uncertain slot.
2. `R1` execution (`p = 0.85 > 0.50`) + Undo within 5s → state cleanly restored.
3. `R3` at `p = 1.00` → NEVER auto-executes; always emits `PENDING_R3_CONFIRMATION`.
4. **Conflicting commands** in one utterance targeting the same addressee/entity (e.g., *"Kovacs, evacuate Bay 1 and restock Bay 1"*) → execute **NEITHER** of the conflicting pair; NPC asks which.
5. **Invalid schema / unknown enum** → rejected safely without mutating state, fallback response emitted.
6. **Hallucinated memory / faithfulness violation** → caught by faithfulness checker, falls back to safe template.
7. **Circuit breaker / timeout simulation** (`> 1.5 s` mock provider stall) → falls back to template immediately, zero tick block, retries after 30 s cooldown.
8. **Fuzzing suite:** ≥ 25 ambiguous, truncated, noisy, contradictory, and multi-intent utterances verified for zero crashes and expected gate outcomes.
9. **Latency Masking:** Validated order emits an immediate authored acknowledgment bark (`<= 150 ms` timestamped event) before any delayed detailed reply.

---

## 8. Strict IP Compliance & Invented SKU Catalog (Spec §1)

**FORBIDDEN STRINGS (zero matches allowed anywhere in `browser-prototype/src/`):**
`IKEA` (outside internal codename comments if avoided entirely), `LACK`, `BILLY`, `KALLAX`, `NISSEDAL`, `ALEX`, `Hej!`, `Swedish Meatballs`.

**Approved Store & SKU Catalog (Port Verran / Åsland Superstore):**
- Brand: **Flatpack Empire** · **Åsland Superstore** (Port Verran Sector 4)
- Invented SKUs:
  - `SHELF-70` — Modular Cube Shelf (Birch / Slate) · `$79` · Self-Serve Aisle 05
  - `DESK-120` — Worktable Desk 120cm (Birch / Charcoal) · `$149` · Self-Serve Aisle 02 / Showroom B2
  - `SOFA-300` — Fjord 3-Seat Modular Sofa (Sage / Linen) · `$489` · Showroom B1
  - `WARD-210` — Sliding Storage Wardrobe (Oak / Matte Black) · `$329` · Self-Serve Aisle 06
  - `MIRR-80` — Frame Wall Mirror 80cm · `$64` · Showroom B2
  - `LAMP-40` — Industrial Task Lamp · `$45` · Market Hall / Showroom
  - `BIRCH-PALLET` — Bulk Birch Flatpack Pallets (Warehouse Bay 1 lower/upper racks) · `$220`
  - `BISTRO-PLATE` — Nordic Bistro Hot Plate · `$11` · Food Court (`Åsland Bistro`)

---

## 9. Non-Colliding Hotkey Map (Resolving Spec Open Question #4)

| Key | Action |
|---|---|
| `WASD` / Arrows | Move player (1st Person) / Pan camera (Isometric) |
| Mouse / Drag | Look around (Pointer Lock on canvas click OR right-click/drag fallback) / Orbit & Zoom (Isometric) |
| `Tab` | Smoothly toggle **First-Person Floor** ↔ **Isometric Manager Tablet** |
| `E` | Interact / Talk to focused NPC or Inspect focused Aisle/Dock |
| `R` | Open/close Quick-Order **Radial Menu** |
| `/` or `Enter` | Focus **Command / Utterance Bar** (with Hero Utterance quick-fill & Confidence Slider) |
| `T` | Toggle **Tasks** panel |
| `F` | Toggle **Event Feed** panel |
| `M` | Toggle **Store Overview / Debt & Reputation Ledger** modal |
| `1` / `2` / `3` / `Space` | Simulation speed: `1x`, `2x`, `4x`, `Pause/Resume` |
| `Z` | Execute active **R1 5-second Undo** |
| `Esc` | Release pointer lock / close active modal or radial |
