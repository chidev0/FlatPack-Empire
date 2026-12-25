# Flatpack Empire (chIKEA-2071) Browser Prototype • Swarm Instructions

Read `docs/spec-rev2.md`, `docs/interfaces.md`, `docs/prototype-design.md`, `WORKFLOW.md`, and your active brief (`/home/chi/IdeaProjects/FlatPackEmpire/handoff.local/FOR_*.md`). Confirm your worktree, branch (`proto/browser-2071`), working tree, and base SHA before editing.

## Hard Zero-AI Codebase Boundary (Non-Negotiable)
The Java codebase in `src/**` (and branches `master`, `v4-core-simulation`, `v5-ledger`, `v3-*`) is **100% manually written by Manny with zero AI code**.
- **NEVER edit, format, rename, or delete anything under `src/**`**, `README.md`, `.gitignore`, `FlatPack Empire.iml`, or any pre-existing file from `v4-core-simulation`.
- **ALL** browser prototype code, assets, tests, and config MUST live strictly inside `browser-prototype/**` on isolated branch `proto/browser-2071` (worktree `.worktrees/browser-proto`).
- `proto/browser-2071` is an isolated prototype branch and is **NEVER merged** into `v4-core-simulation` or `master`.
- You MAY read `src/**` read-only for domain fidelity (zones, LIFO delivery truck, FIFO checkout queues, product categories).

## Roles & Authority (Night Sea Swarm Model)
- **Manny (Owner):** Sets priorities, retains visual/UX sign-off, and authorizes direction or promotion.
- **Gemini 4 Neon (Main Orchestrator & Final QA):** Owns architecture, `docs/interfaces.md`, `docs/prototype-design.md`, task delegation (`handoff.local/FOR_*.md`), verification, and final technical & visual QA (`PASS / REVISE / BLOCKED`) on Manny's behalf. Does not author product code directly unless explicitly tasked as a fallback, and does not spend `mumo` wallet credits—all implementation uses Manny's local CLI subscriptions.
- **Claude Code (Opus 5.6 — Primary Implementer):** Owns full implementation, tests, 3D visual craft, and self-verification inside `browser-prototype/**` per `handoff.local/FOR_CLAUDE.md`. Has full autonomy over internal module structure, Three.js procedural craft, shaders, lighting, and UI polish within the hard contracts.
- **Astra (Codex CLI — Standby / Future Track & Reviewer):** Not assigned to review or implement Wave 1 (per Manny's direction: Claude-primary build + Neon QA). Keep `handoff.local/`, `CRITIC.md`, and modular contracts clean so Astra can plug into future waves or cross-reviews seamlessly.

## Isolation, Autonomy & Verification Rules
- **One active writer per worktree:** Work exclusively inside `/home/chi/IdeaProjects/FlatPackEmpire/.worktrees/browser-proto`.
- **Contracts over recipes:** Briefs and `docs/interfaces.md` lock hard boundaries (sim/renderer decoupling, rev 2 math & failure-mode invariants, IP compliance, hotkey map, verification gates). Within those boundaries, optimize for the highest engineering and visual craft.
- **Pure-sim separation (ADR-1):** `browser-prototype/src/sim/**` MUST have **zero** imports of `three`, `react`, `window`, or `document`. It must run headlessly in Node/Vitest, deterministically from a seed, at high tick throughput.
- **Strict IP Compliance (Spec §1):** ZERO real IKEA brand or product names (`IKEA`, `LACK`, `BILLY`, `KALLAX`, `NISSEDAL`, `ALEX`, `Swedish Meatballs` trade dress) anywhere in `browser-prototype/**`. Use invented Port Verran SKUs (`SHELF-70`, `DESK-120`, `SOFA-300`, `WARD-210`, `LAMP-40`, `BIRCH-PALLET`, `BISTRO-PLATE`, etc.) and Nordic slate/steel/birch/cobalt/amber industrial trade dress.
- **Evidence required:** Report exact commands, test pass/fail counts, G0 determinism & timing numbers, changed files, protected-path diff confirmation (`git diff v4-core-simulation -- src/` = empty), and rendered Chromium screenshots in `/home/chi/IdeaProjects/FlatPackEmpire/handoff.local/FROM_CLAUDE.md`.
- **Do not commit or merge** unless explicitly instructed in the active brief; leave changes uncommitted in `.worktrees/browser-proto` for Neon QA inspection.
