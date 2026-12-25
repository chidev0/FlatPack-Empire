# Flatpack Empire Browser Prototype • Worktree & Handoff Workflow

Modeled directly on `/home/chi/night-sea/WORKFLOW.md`, adapted for a **Claude-primary** build (with Astra on standby for future waves) and a **zero-AI manual Java codebase** on `v4-core-simulation` / `master`.

## 1. Worktree Layout (Zero Touch on Manual Java Branches)

| Track | Branch | Path | Permitted Scope |
|---|---|---|---|
| **Manual Java Core (Manny — READ-ONLY)** | `v4-core-simulation` / `master` | `/home/chi/IdeaProjects/FlatPackEmpire` | Strictly human-authored. Zero AI edits ever. |
| **Orchestrator & QA (Neon)** | `proto/browser-2071` | `.worktrees/browser-proto` + `handoff.local/` | `AGENTS.md`, `CLAUDE.md`, `WORKFLOW.md`, `CRITIC.md`, `docs/**`, `mockups/**`, `handoff.local/FOR_*.md` |
| **Browser Prototype Implementer (Claude Code / Opus 5.6)** | `proto/browser-2071` | `/home/chi/IdeaProjects/FlatPackEmpire/.worktrees/browser-proto` | `browser-prototype/**` + `handoff.local/FROM_CLAUDE.md` |
| **Future Track / Cross-Reviewer (Astra — Standby)** | `proto/<future-track>` | `.worktrees/<future-track>` | Added on demand in future waves if Manny requests Astra |

Local exclusions `.worktrees/` and `handoff.local/` live in `.git/info/exclude`, keeping `git status` on `v4-core-simulation` completely untouched.

## 2. Wave 1 Execution Loop (Claude-Primary + Neon QA)

1. **Neon** authors governance docs, contracts (`docs/interfaces.md`, `docs/prototype-design.md`), stages `docs/spec-rev2.md` and visual references in `mockups/`, and writes `handoff.local/FOR_CLAUDE.md`.
2. **Claude Code (Opus 5.6)** implements the full interactive Three.js + TypeScript + Vite browser prototype inside `.worktrees/browser-proto/browser-prototype/`, verifies via Vitest (sim determinism, economy, multi-intent parser, reversibility & failure modes), TypeScript typecheck, production build, and Playwright/Chromium visual screenshot captures across all key views, and writes its evidence report to `handoff.local/FROM_CLAUDE.md`.
3. **Neon Final QA:** Reviews diffs (confirming `0` touches outside `browser-prototype/**`), runs automated tests & build directly inside `.worktrees/browser-proto/browser-prototype/`, inspects every rendered screenshot side-by-side against `mockups/` using `CRITIC.md`, and issues **PASS**, **REVISE**, or **BLOCKED**.
4. **Manny Visual & Playtest Sign-Off:** Opens the live prototype in his browser (`npm run dev` or `npm run preview`) and decides next steps (including whether to bring Astra in for future waves or cross-review).

## 3. Using the Local Handoff Relay (`handoff.local/`)

- In **Claude Code**:
  `Read "/home/chi/IdeaProjects/FlatPackEmpire/handoff.local/FOR_CLAUDE.md" and follow it.`
- In **Codex CLI (Astra)** *(future waves)*:
  `Read "/home/chi/IdeaProjects/FlatPackEmpire/handoff.local/FOR_ASTRA.md" and follow it.`
- Back in **Neon (Antigravity)**:
  `Claude is done`
