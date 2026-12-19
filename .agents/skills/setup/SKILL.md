---
name: setup
description: 'Use when invoked directly, or when the user wants to set up or onboard a project for coding agents (instruction files, review config, skills). Scans the project, interviews the user, then writes minimal, clean instruction files.'
argument-hint: <focus, optional>
---

# setup

Help the user set up agent instructions for this project. Ask, then write little.

Less is better: agents follow short files better; boilerplate costs context and adds confusion without helping. Only write what the agent can't find out from the code itself. If the user passes a focus (e.g. a subsystem or review file), scope the setup to that instead of redoing the root file.

## 1. Scan

Run one read-only worker (prefer reading configs over running commands; never change state or run untrusted scripts) to report:
- project purpose, tech stack, existing build/test/lint commands (noting excluded folders or skipped suites), deployment hints, subsystems, and obvious confusion hotspots (active migrations / two-pattern areas, unignored generated dirs, stale or conflicting docs)
- existing agent surfaces for the harnesses in this repo (e.g. `AGENTS.md`, `CLAUDE.md`, nested rules, review config, skills, hooks — detect what's there, don't assume) plus any load/shadowing traps
- linters, formatters, type checkers, and hooks (rules they enforce stay out of prose)

Ask before reading files outside the repo (global rules, project memory); if approved, check them briefly so new repo rules won't contradict or pull against them (never quote private notes or secrets). Summarize what was found in a few lines.

## 2. Pick the instruction file

Ask which harnesses the user/team uses if not obvious. Prefer one canonical root file (usually `AGENTS.md`); migrate mixes into it, avoid symlinks, and only keep a shim if a harness requires one (verify current harness loading rules instead of assuming). If only `CLAUDE.md` exists and only Claude Code is used, keep it.

If an instruction file already exists, briefly note obvious bloat, stale claims, mixed *is/should* rules, or contradictions before interviewing so you don't carry them forward.

## 3. Interview

Ask only what the scan couldn't answer (max ~5 questions per round; skip what's clear):
- 1–2 sentences on what the project does; deployment (where, how, can the agent see logs?)
- design principles, dos and don'ts (ask *why* for non-obvious rules; unpack vague rules or internal terms), and how to test / validate a change
- may the agent commit? when, and the message format
- optional: canonical pattern for any active migration or legacy area, AI comment/doc prefix, logging, expected blind spots (e.g. no deploy logs, context-polluting files, stale docs, excluded lint/test folders)

## 4. Draft

Keep the root file short (aim for well under 100 lines, and keep total startup load lean), covering only non-obvious essentials from Scan and Interview. Before showing the draft, check that it is clean:
- concrete and self-contained (no vague rules or undefined terms); add a short *why* when a rule isn't obvious
- clearly separates *how it currently is* from *how new code should be written*, with 1-line signposts for active migrations or known confusion hotspots
- no hard contradictions or soft pulls against existing surfaces, global rules/memory (if read), or observed harness behaviour
- any imports or scoped rule globs resolve cleanly

Leave out:
- review hints (distort implementers → put in a review-only file like `REVIEW.md`, with only a 1-line signpost in the root file to read it when reviewing and not when implementing)
- anything a linter, formatter, hook, or type checker enforces
- situation-specific details the agent can work out itself
- subsystem-only details (→ nested file) and copies of existing docs (→ link them)

Show the draft and wait for the user's go before writing; apply requested edits.

## 5. Optional extras

Offer, don't push:
- **Review instructions** (e.g. `REVIEW.md`): review-only guidance (what reviewers should check, accepted trade-offs), if they do agent reviews — plus a 1-line signpost in the root instruction file (e.g. `AGENTS.md`) to read it only when reviewing, not when implementing.
- **Deterministic guardrails**: hooks, permission rules, or ignore files for hard "don'ts" or context-polluting/generated dirs instead of prose.
- **Nested instruction files** for subsystems, or a concise **project skill** for a recurring workflow (deploy, release, migration — keep inputs and checkpoints explicit).
- **aitools skills**: `DO_NOT_TRACK=1 npx skills add bjuergens/aitools`.

## 6. Report

List files written/changed, any remaining repo-level confusion hotspots worth cleaning up later (e.g. stale docs, active migrations), and remind the user to verify the new file actually loads in a fresh session.
