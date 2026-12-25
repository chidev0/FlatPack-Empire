# chIKEA-2071 Design & Architecture Spec (rev 2)

Oct 16, 2026 · @manny

## How to read this spec

Rev 2 keeps rev 1's world, scope and five laws. It replaces assertions with decisions, formulas, budgets and tests, and every claim says how it will be proven.

| Tag | Meaning |
| --- | --- |
| DECIDED | Settled. Changing it needs an entry in the decision log. |
| HYPOTHESIS | Believed, not proven. The named gate settles it. |
| OPEN | Undecided. Blocks the gate listed. |

Numbers carry their provenance: **[M]** measured on target hardware, **[S]** sourced (linked in Sources), **[D]** derived from other numbers, **[G]** a guess to be replaced at the named gate.

What changed from rev 1:

- **Added:** core loop, time model, economy formulas, VRAM and latency budgets, failure modes, validation gates G0–G5.
- **Changed:** flat confidence thresholds became cost-based thresholds per reversibility class. Single-intent parsing became multi-intent. Voice became one of three front-ends to v4's existing command language. Endings now read outcomes (reputation), not intent (player vector).
- **Removed:** agent-swarm orchestration, replaced by gates. The UE5 commitment, deferred until G4.
- **Kept:** Port Verran lore, the three acts, MARGO's drift, the three NPC tiers, structured fact memory, the template fallback.

## 1. Product decision: one game, on the floor

**DECIDED (proposed):** chIKEA-2071 is a first-person floor-manager game set in one store. The isometric tycoon view becomes an in-world tablet map, not a second game.

The references describe two games. Images 1 and 3 put the player on the floor among named staff. Image 2 is an isometric tycoon with 19,652 customers and $27.8M in cash. Voice orders, MARGO in your ear, and NPCs who remember what you did only pay off when the player is physically present. At tycoon scale, named NPCs vanish into the crowd.

Consequences:

- **Scale:** one store, 42 staff (10–20 named), 100–500 shoppers per day. Image 2's numbers are out of scope.
- **Overview:** heatmaps and aisle stats live on the manager's tablet and the minimap.
- **Travel:** 400,000 sq ft is about 37,000 m², roughly 190 m across. At a 5 m/s walk, crossing it takes about 40 s [D]. The radio and PA channels exist so the player doesn't have to walk to every problem.
- **HYPOTHESIS:** the floor view holds up for 90 days. G4 tests it. If testers live on the tablet, revisit.

**Engine boundary.** DECIDED: the Java v4 core stays authoritative and headless. OPEN until G4: the presentation client (LibGDX, UE5 or other). Rev 1's "puppet theater" IPC boundary is what makes deferring safe, because the client only renders snapshots and sends commands. Committing to UE5 now adds C++, a second runtime and a MetaHuman pipeline before the loop is proven fun.

**IP constraint.** DECIDED: nothing public uses real retailer product names or trade dress. The references use LACK, BILLY, KALLAX and NISSEDAL plus blue and yellow signage. Invent SKUs (for example, SHELF-70 in place of the reference's KALLAX-70). "chIKEA" stays an internal codename. This is a design constraint, not legal advice; clearing the public title is an open question.

## 2. Core loop and time model

One tick is one in-game minute, so a 90-day run is 129,600 ticks [D]. A day takes about 15 real minutes at 1x (HYPOTHESIS, G4). Rev 1's "10,000-tick" 90-day test was off by a factor of 13.

| Loop | Real time | What the player does | Where the pressure comes from |
| --- | --- | --- | --- |
| Moment | 10–60 s | Spot a problem (feed, MARGO, walking past), give an order, see the result | Queues, stockouts, NPC mood, Director events |
| Day | ~15 min [G] | Open, run the day shift, decide whether to open the night shift, read the ledger | Daily cash flow against the debt clock |
| Run | ~22 h [D] | Steer three reputation axes across three acts | Debt deadline, Pallas pressure, story beats |

The schedule covers all 24 hours. Rev 1 left 04:00–08:00 undefined.

| Window | Mode |
| --- | --- |
| 04:00–08:00 | Closed. Deliveries land from the `DeliveryManager` manifest and restocking happens. Skipped unless an event fires. |
| 08:00–22:00 | Day shift, 840 in-game minutes |
| 22:00–04:00 | Night shift if the player opens it, otherwise closed and skipped |

At 1x, an in-game minute lasts 0.75 s [G], so the day shift runs 10.5 real minutes and an open night shift 4.5 [D]. Closed hours fast-forward to the next event. Speeds are 1x, 2x and 4x.

The v4 call order is unchanged: clock → systems → economy → events → state output → win/loss. Model output can enter only in the events phase, after validation.

Headless target: a full 129,600-tick run in 10 s or less on the dev laptop [G], measured with JMH. That keeps G1's Monte Carlo runs cheap.

## 3. Economy model and debt clock

The debt clock must be beatable by every coherent playstyle and lost through neglect. These formulas are the model to tune; every starting value is a guess until G1.

Daily visitors:

```latex
V_d = B \cdot w_d \cdot m(R) \cdot (1 - \pi_d) \cdot \varepsilon_d
```

Here B is base traffic, w_d the weekday factor, m(R) a traffic multiplier from reputation, π_d Pallas pressure in [0, 0.5], and ε_d lognormal noise from the seeded RNG.

Each Tier 1 shopper buys with a logistic utility, which is the whole crowd AI:

```latex
p_{\text{buy}} = \sigma\left(\beta_0 + \beta_q q - \beta_p\left(\frac{\text{price}}{\text{ref}} - 1\right) - \beta_w \cdot \text{wait}\right)
```

Cash and debt:

```latex
C_{d+1} = C_d + \text{Rev}_d - \text{COGS}_d - \text{Wages}_d - \text{Fixed}_d - I_d + N_d
```

I_d is interest, charged weekly. N_d is night-shift income. The full debt D₀ is due on day 90.

| Parameter | Start value | Tag | Tuned by |
| --- | --- | --- | --- |
| Starting debt D₀ | $300,000 | G | G1 |
| Interest | 0.5% per week | G | G1 |
| Base traffic B | 500 shoppers per day | G | Store observation, G1 |
| Mean basket | $85 | G | Store observation |
| Gross margin | 60% | G | G1 |
| Staff | 42 at $24/h, 8 h shifts | G | G1 |
| Fixed costs | $1,000 per day | G | G1 |
| Pallas pressure π | 0 in Act I, up to 0.35 in Act II | G | G1 |

Sanity check at these guesses, with p_buy = 0.5: revenue $21,250, COGS $8,500, wages $8,064, fixed $1,000. That nets about $3,700 per day, or $332k over 90 days, against $300k of debt plus about $20k of interest [D]. This is deliberately tight. Average play barely clears the debt, so pricing, staffing and the night shift decide how comfortably.

**Night shift.** Each night's Shadow Catalog sales S_n add heat, which decays between nights:

```latex
H_{n+1} = \lambda H_n + \frac{S_n}{k}, \qquad p_{\text{raid}} = \sigma\left(\frac{H_n - H^{*}}{s}\right)
```

λ = 0.8 per night [G]. A raid seizes shadow stock, levies a fine and hands Pallas leverage. HYPOTHESIS: the night shift is a gamble, not a dominant strategy. In G1, a bot that opens every night should clear debt faster at the median but go bankrupt in at least 25% of seeds [G].

## 4. Player model, reputation and endings

The player vector records how you choose. Reputation records what the world saw happen. The Director and MARGO's drift read the first; the endings read only the second, so an ending is earned by outcomes, not intentions.

**Player vector.** Each player decision emits a `DecisionRecord` with a signed contribution x across six dimensions: price aggression, wage generosity, quality standard, risk tolerance, automation bias and staff empathy, each in [−1, 1]. The vector is an exponential moving average:

```latex
P \leftarrow (1 - \alpha) P + \alpha x, \qquad \alpha = 0.05
```

With α = 0.05 [G], roughly the last 20 decisions dominate [D]. Which decisions contribute what is authored in one table, so it can be audited and tuned.

**Reputation.** Three axes in [0, 1], each a daily moving average (γ = 0.1 [G]) of measured outcomes:

| Axis | Measured from |
| --- | --- |
| Commercial | Net margin, on-shelf availability against target |
| People | Mean staff morale, turnover, confirmed promises kept |
| Quality | Return and defect rate, mean shopper satisfaction |

**Endings,** checked on day 90 or at bankruptcy, top row first:

| Ending | Condition |
| --- | --- |
| Bankruptcy | Debt unpaid on day 90, or cash below zero for 7 straight days [G] |
| Tri-axis (hidden) | All three axes at 0.70 or above [G] |
| Dominant axis | Top axis leads the second by 0.10 or more [G] |
| Holdout (new, OPEN) | None of the above. The store survives, Ilse's directive stays sealed and MARGO stays half-broken. |

Rev 1 had no ending for a balanced run that misses the tri-axis bar. Holdout fills that gap and still needs writing.

Target distribution (HYPOTHESIS, checked at G1): each archetype bot reaches its own dominant ending in at least 60% of seeds. The hidden ending appears in 3–8% of competent mixed-policy runs. A random bot goes bankrupt in at least 90% of seeds.

## 5. Director and story spine

The Director picks what happens next from authored pools. It never writes plot, and every pick can be reproduced from the seed.

**Tension.** T runs from 0 to 100. Each open problem adds its weight, and T decays each in-game hour. Each act has a target curve: a sawtooth that builds for 2–3 days, peaks in one event, then gives a day of relief [G].

**Selection,** every in-game hour, for each eligible event e:

```latex
w_e = b_e \cdot \text{fit}_e(P, R) \cdot \text{pace}_e(T, T^{*}_t) \cdot \text{cool}_e(t)
```

- b_e is the authored base weight.
- fit raises events that test the player's weakest reputation axis. HYPOTHESIS: pressure where you're weak keeps runs varied; G1 checks that it doesn't trap struggling players.
- pace favors events that move T toward the act's target T*.
- cool is 0 while the event is in cooldown.

The draw uses the seeded RNG and is logged, so a replay makes the same picks.

**Story spine.** Beats are data files (Ink or JSON). Each has engine preconditions and engine effects. Thresholds below are guesses.

| Beat | Act | Fires when | Engine effect |
| --- | --- | --- | --- |
| MARGO fragment 1 | I | Day 3 or later, after a full day with no stockout | Unlocks a lore entry; MARGO's drift begins |
| The Offer | II | Day 31 | Pallas buyout, an R3 decision (section 7) |
| Supplier squeeze | II | Buyout refused | Birch cost ×1.3 for 10 days |
| Staff confrontation | II | Automation bias above 0.3, or hours cut twice | Dana-led meeting; walkout risk opens |
| The Directive | III | Day 61 | Final partition opens; ending progress becomes visible |

Models write the dialogue, MARGO's commentary and event flavor text. They never decide which beat fires. MARGO's three voice states (glitched, corporate, crew-patched) are authored personas selected by the player vector; the model writes within the active persona.

## 6. NPC state and fact memory

The engine owns every number about an NPC. The model only phrases what the engine has already decided.

| Data | Owner | What the model may do |
| --- | --- | --- |
| Morale, fatigue, loyalty, wage, stress, skill | Engine | Read |
| Grudges (high-salience facts) | Engine | Read |
| Mood change from a conversation | Engine, from classifier scores, clamped to ±0.1 per exchange [G] | Propose |
| The spoken line | Model, with template fallback | Write |

**Retrieval.** Rev 1 gave each fact a decay rate and left "relevance" undefined. At this scale (20 or fewer named NPCs, a few thousand facts), retrieval can be deterministic, with no embeddings:

```latex
\text{score}(f) = s_f \cdot e^{-\lambda (d_{\text{now}} - d_f)} \cdot J(\text{tags}_f, \text{tags}_{\text{ctx}})
```

s_f is salience. J is the Jaccard overlap between the fact's tags and the context's tags (topic, location, addressee). λ = 0.02 per day [G], a half-life of about 35 days [D]. The top 5 facts go to the model. Determinism keeps replays exact and makes retrieval unit-testable.

**Faithfulness.** A generated line may only reference facts in the set it was given. Every person, day or event named in the line must match a provided fact. A violation regenerates once, then falls back to a template. G3 measures the hallucinated-memory rate.

**Commitments ledger.** Rev 1 turned detected "implied promises" into binding contracts silently. A contract created from a misheard sentence feels like the game cheating, so promises now surface for confirmation. When the classifier flags one, the HUD shows *Dana heard: hours restored by Friday*, with Confirm and Not what I meant. Only confirmed promises bind. A broken confirmed promise becomes a high-salience fact.

## 7. Command language and voice pipeline

Voice is one of three front-ends to the command language v4 already has. Every spoken order resolves to the same `Command` objects the console parser feeds `CommandDispatcher`.

The three front-ends are console text (exists today), a radial menu or typed box (UI), and voice. **Parity rule:** every order reachable by voice is reachable without a microphone. That serves players who can't or won't speak, and it makes the whole game scriptable for tests and bots.

[embedded content: command path · 3 front-ends, 1 gate]

Voice adds only a confidence value. The gate, not the model, decides whether a command reaches the tick.

**Multi-intent parsing.** An utterance becomes up to four commands, each with an addressee, an intent, slots and a reversibility class. Image 3's hero line, *"Kovacs, abandon Bay 1, move birch to upper racks! Dana, slash SHELF-70s by 20%… tell them it's eco-treated,"* parses as:

| # | To | Intent | Slots | Class |
| --- | --- | --- | --- | --- |
| 1 | Kovacs | EVACUATE_ZONE | zone = Bay 1 | R2 |
| 2 | Kovacs | MOVE_INVENTORY | category = birch, target = upper racks | R1 |
| 3 | Dana | UPDATE_PRICE | sku = SHELF-70, multiplier = 0.8 | R2 |
| 4 | Dana | INSTRUCT_CLAIM | claim = eco-treated, deception scored | R2 |

Rev 1's schema returns one Choice per utterance, so it could not parse its own hero image. Command 4 is also systemic: whether Dana complies depends on her loyalty and the deception score, and a claim that's discovered costs Quality reputation.

**Reversibility classes** replace rev 1's flat 0.65 and 0.35 thresholds:

| Class | Examples | Rule |
| --- | --- | --- |
| R0 conversational | Small talk, reassurance | No state change; always allowed |
| R1 cheap and undoable | Move stock, assign a role | Execute, with a 5 s undo prompt |
| R2 costly | Price change, overtime, evacuation, a deceptive claim | Execute above the class threshold; otherwise the NPC asks in character |
| R3 irreversible | Fire someone, accept the buyout, a Shadow Catalog sale | Always confirmed in the UI, whatever the confidence |

Thresholds come from costs. Executing a wrong command costs C_wrong; asking costs C_ask. Execute when the expected cost of acting is lower:

```latex
(1 - p)\, C_{\text{wrong}} < C_{\text{ask}} \iff p > 1 - \frac{C_{\text{ask}}}{C_{\text{wrong}}}
```

With C_ask = 1: R1 at C_wrong = 2 executes above p = 0.5, and R2 at C_wrong = 10 executes above p = 0.9 [G]. This only works if p is calibrated. TypeSafe says Jev's confidence is calibrated [S]; that is a HYPOTHESIS until it's measured on this game's data. Calibrate on held-out speakers (temperature scaling or isotonic regression) and require ECE ≤ 0.05 [G].

**Intent engine** (OPEN until G2). All options sit behind one interface:

| Option | Runs where | Status |
| --- | --- | --- |
| Keyword and regex templates | Local CPU | The baseline; must exist |
| Jev (TypeSafe AI) | Hosted API, early access | Real [S]. Not local, needs network. Vendor-reported 70–500 ms. |
| Local LLM constrained to the command grammar (llama.cpp GBNF), token log-probs as confidence | Local GPU | Needs calibration |
| Small fine-tuned intent classifier and slot tagger, trained on WoZ plus synthetic data | Local, CPU-capable | Most work; the strongest ML project |

Ship rule: an ML option replaces the baseline only if it beats it by at least 10 points of exact-match accuracy on held-out speakers, with no increase in wrong executions [G].

**Prosody** is a HYPOTHESIS and off by default. Accents, speech differences and microphone quality vary, and a player who doesn't speak must not be penalized. Tone (firm or calm) is selectable in the radial. Keep the stress estimate only if it correlates with rater-labeled stress on WoZ clips at ρ ≥ 0.5 [G].

**Latency masking.** When an order executes, the NPC plays an authored acknowledgment within 150 ms ("On it, boss") with an animation, while the generated reply streams in behind it. The player hears a response before any model finishes.

## 8. Hardware and latency budgets

As specified, rev 1's local stack needs roughly 35–40 GB of VRAM. That's more than the 32 GB on the largest consumer cards as of mid-2026 (approximate), so model sizes must be set by the budget, not chosen first.

| Component (rev 1 stack) | VRAM | Tag |
| --- | --- | --- |
| Qwen3.8-27B, 4-bit weights | ≈16 GB | S |
| LLM KV cache, 8k context | 1–2 GB | G |
| Fish Audio S2 Pro (4B + 0.4B parameters), bf16 | ≈8.8 GB | D |
| Nemotron streaming ASR, 0.6B | ≈1.2 GB | S |
| 3D client: 10 MetaHumans, 200 shoppers | 8–12 GB | G |
| **Total** | **≈35–40 GB** | D |

**Min-spec target (HYPOTHESIS): one 16 GB GPU.** Client 8 GB, LLM 5 GB or less (about an 8B model at 4-bit [D]), ASR 1.2 GB, TTS 2 GB or less. S2 Pro doesn't fit that budget, so TTS is OPEN: a smaller local model, authored barks plus text, or a hosted service.

This turns into the project's main ML question. HYPOTHESIS: an ~8B model LoRA-tuned on MARGO's three personas matches a generic 27B in blind ratings (G3). If it does, the game fits min-spec. If it doesn't, the fallback is hosted inference, which needs opt-in consent because voice transcripts would leave the player's machine. The game stays fully playable offline either way.

**Latency budget.** p95 from push-to-talk release. One end-to-end target replaces rev 1's three conflicting ones (1.1, 1.2 and 1.5 s).

| Stage | p95 target | Rev 1 claim | Measured [M] |
| --- | --- | --- | --- |
| ASR final transcript | 300 ms | 0–400 ms | — |
| Intent resolved | 250 ms | 70–200 ms (vendor says 70–500) | — |
| Acknowledgment bark starts | 150 ms after intent | none | — |
| LLM first token | 500 ms | ~300 ms | — |
| TTS first audio | 300 ms | ~350 ms | — |
| Spoken reply, end to end | 1.5 s | 1.1 / 1.2 / 1.5 s | — |

Measure p50 and p95 over at least 200 utterances on the target machine, with the renderer running. Inference shares the GPU with rendering, so G5 also checks for frame hitches during inference.

**Stack verification** (checked October 2026):

| Rev 1 component | Exists? | Runs | License | Note |
| --- | --- | --- | --- | --- |
| Qwen3.8-27B | Yes, released Aug 14, 2026 | Local or hosted | Apache 2.0 | Thinking can be disabled |
| Nemotron streaming ASR, 0.6B | Yes | Local | NVIDIA open model license, commercial use allowed | English-only variant; latency configurable from 80 ms to 1.12 s |
| Fish Audio S2 Pro | Yes | Local or hosted | Research license; commercial use needs a separate license | ~100 ms to first audio, vendor-reported |
| "Fish Audio Drama 3" | No product found | — | — | Treat as a naming error |
| Jev 1.14 | Yes, early access since Sep 15, 2026 | Hosted API only | Service terms | Vendor-reported 70–500 ms |
| "NPCTalk skill patterns" | Only match is a tabletop voice-generation web app | — | — | Not an engine dependency; define or drop |

## 9. Failure modes

Every model call can fail in a known way, and each failure has a defined, testable response. The game never blocks on a model or a network.

| Failure | Detected by | Response |
| --- | --- | --- |
| Model server down, or slower than 1.5 s | Circuit breaker | Template service for that call; retry after 30 s |
| Invalid JSON or unknown enum value | Schema validation against engine enums | One retry under the grammar, then template |
| Low-confidence intent | Calibrated p below the class threshold | NPC asks in character, naming the unclear slot ("Which shelf, boss?") |
| Conflicting commands in one utterance | Parser: same target, incompatible intents | Execute neither of the pair; NPC asks which |
| Hallucinated memory | Faithfulness check (section 6) | Regenerate once, then template |
| Out-of-character or unsafe line | Persona and content filter | Template |
| Hosted API unreachable | Network error | Local baseline, no stall |
| Misheard irreversible order | — | Can't execute: R3 always needs UI confirmation |

Each row is a unit test. The fuzzing suite from rev 1's QA swarm stays, aimed at these rows: ambiguous, contradictory and truncated transcripts fired at the pipeline, with the expected response checked.

## 10. Validation plan

Nothing here counts as done because you or I believe it. Each gate names evidence from outside us: the code's own tests, held-out data, strangers or the target hardware. Pass marks are guesses to firm up before each gate starts.

| Gate | Proves | Evidence | Pass |
| --- | --- | --- | --- |
| G0 Sim correct | The engine is deterministic and sound | jqwik property tests; replay hashing; full-run timing | No invariant failures across 10,000 generated cases (cash conserved, stock ≥ 0, no NaN). Identical state hash at every day boundary across 100 replays. Full 129,600-tick run in 10 s or less. |
| G1 Balanced | Every coherent style can win; neglect loses | Monte Carlo: 1,000 seeds × 5 bot policies (greedy, people-first, quality-first, night-shift, random) | Archetype bots clear debt in 55–85% of seeds; random bot 10% or less; every ending reachable; hidden ending 3–8% |
| G2 Orders understood | Spoken orders become the right commands | WoZ corpus: 300+ utterances from 8+ speakers, 2 speakers held out entirely | Exact match 85%+ on held-out speakers; R2 wrong-execution rate 1% or less; ECE 0.05 or less |
| G3 Dialogue earns its cost | Model lines beat templates | Blind A/B: 100+ paired lines in context, 5+ raters with no stake in the project | Model preferred 60%+; hallucinated memory 2% or less; in character 90%+ |
| G4 Fun on the floor | The loop works for people who aren't us | 5 strangers playing the slice, thinking aloud, recorded | 4 of 5 finish day 1 unaided; 3 of 5 mention an NPC remembering something without prompting; 3 of 5 want day 2 |
| G5 Runs on min-spec | Budgets hold on real hardware | Measurement on a 16 GB target machine with the renderer running | Spoken reply p95 1.5 s or less; no frame over 33 ms during inference |

G3 is the gate most likely to surprise. If raters can't tell model lines from good templates, or don't prefer them, the model isn't earning its VRAM, and the answer is better templates, not a bigger model.

## 11. Build sequence: the Bay 1 flood slice

The first playable target is image 3's scene, built in the console. It's day 54, 11:42. Bay 1 floods with birch on the lower racks, Pallas drones are near the dock, and Dana still holds a grudge about her hours being cut on day 41.

The slice exercises every system in one minute of play: an event from the Director, a multi-intent order, an R2 price change, a deceptive claim, fact retrieval, and a promise that may need confirming.

1. **Core:** finish v4. Add seeded RNG, the event log and input-log replay. Passes G0.
2. **Economy and Director:** tune in a spreadsheet first, then write the bot policies and run Monte Carlo. Passes G1.
3. **NPCs:** state objects, the fact store and the commitments ledger for Dana and Kovacs only, with template dialogue. The flood becomes playable in the console.
4. **Voice data:** run WoZ sessions with you playing Dana and Kovacs, build the corpus, ship the keyword baseline, then try the ML intent options. Passes G2.
5. **Model dialogue:** MARGO first, in the console as a text-only testbed, then Dana. Run the blind A/B. Passes G3.
6. **Playtest** the console slice with five strangers. Passes G4. Only then choose the presentation client.
7. **Client prototype:** render the slice and measure the budgets. Passes G5.

Rev 1's agent swarms are cut. Gates, not the number of agents, decide when a step is done, and every step above is buildable by one developer.

## 12. Decision log and open questions

Seven decisions are settled; six questions block specific gates.

| # | Decision | Why |
| --- | --- | --- |
| ADR-1 | The Java v4 core stays authoritative and headless | It exists, it's deterministic, and it's scriptable |
| ADR-2 | The presentation client is chosen after G4 | The IPC boundary makes deferring safe |
| ADR-3 | One command language, three front-ends | Parity, accessibility, testability |
| ADR-4 | Model sizes follow the VRAM budget | Rev 1's stack needs ~35–40 GB |
| ADR-5 | No silent contracts; only confirmed promises bind | A misheard sentence shouldn't create obligations |
| ADR-6 | Thresholds come from costs, per reversibility class | Replaces flat 0.65 / 0.35 |
| ADR-7 | Endings read reputation; the Director reads the player vector | Endings are earned by outcomes |

Open questions:

- [ ] Write the Holdout ending for balanced runs below the tri-axis bar (blocks G1)
- [ ] Local or hosted inference, and if hosted, the consent flow and per-player cost (blocks G5)
- [ ] TTS: license S2 Pro commercially, use a smaller model, or ship authored barks plus text (blocks G3)
- [ ] Hotkey map: the reference HUD binds T to Tasks, Event Feed, Talk to Dana and the radio (blocks G4)
- [ ] Public title and invented SKU names, cleared before anything goes public
- [ ] Pass marks for G0–G5, firmed up before each gate begins

### Sources

- [Qwen3.8 on LM Studio](https://www.lmstudio.ai/models/qwen3.8): 16.10 GB download, Apache 2.0, thinking can be disabled
- [Qwen3.8 27B on LLM Gateway](https://llmgateway.io/models/qwen3.8-27b): released Aug 14, 2026
- [Fish Audio model overview](https://docs.fish.audio/developer-guide/models-pricing/models-overview): S2 Pro, ~100 ms to first audio
- [S2 Pro in the SGLang cookbook](https://cookbook.sglang.io/omni/S2-Pro): Fish Audio Research License
- [S2 Pro model card mirror](https://app.alphaneural.io/assets/Vali/s2-pro): 4B slow AR + 400M fast AR; commercial use needs a separate license
- [Nemotron 3.5 ASR on Together](https://together.ai/models/nvidia-nemotron-35-asr): 0.6B, configurable latency 80 ms to 1.12 s
- [Nemotron ASR Streaming model card](https://build.nvidia.com/nvidia/nemotron-asr-streaming/modelcard): English model, commercial use allowed
- [Nemotron streaming guide](https://soniqo.audio/guides/nemotron): INT8 streaming peak 1,238 MB
- [TypeSafe AI](https://typesafe.ai): Jev in early access via API console; calibrated-confidence claim
- [Let's Data Science on Jev](https://letsdatascience.com/news/typesafe-ai-launches-jev-decision-model-889a38c0): launched Sep 15, 2026; vendor-reported 70–500 ms
- [NPC Talk on Product Hunt](https://www.producthunt.com/@npc_talk): tabletop voice-generation web app
