---
name: review-agent-instructions
description: 'Use when invoked directly, or when the user wants agent instructions audited (instruction files, rules, skills, memory, REVIEW.md, settings/hooks). Runs parallel subagents to find load traps, contradictions, soft tensions, stale or mixed is/should content, memory/handoff issues, and bloat. Reports only; changes nothing.'
argument-hint: <path or surface to focus on, optional>
---

# review-agent-instructions

Audit the instructions agents get in this project. Workers (subagents) do the checks. Report findings; don't edit any file.

Less is better: agents follow short files better; every extra rule costs context and adds confusion. Prefer removing or moving content over adding it. If the user passes a focus path or surface, still inventory everything (for cross-surface tensions) and scope the other checks to the target.

## 1. Inventory

Detect which harnesses this repo uses and adapt. List every applicable surface with path, lines, and which harness loads it — check what exists, don't assume: instruction files (e.g. `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, nested/scoped rules, `@`-imports, global files), skills/commands/subagents (project + global), `REVIEW.md` / review config, project memory, behaviour-affecting settings/hooks, tooling/CI configs (linters, formatters, type checkers, hooks), and observed harness behaviour in this session (don't reconstruct the system prompt).

- **Outside the repo** (memory, global files/settings): ask before reading; never quote private notes, env vars or secrets.
- **Load & shadowing traps** (check here, no subagent): shadowed files or precedence traps for the detected harnesses (verify current harness loading rules instead of assuming), broken imports, invalid frontmatter/globs, and total startup lines (root + imports + always-on rules).
- If the harness has a built-in instruction audit or linter, use it as input without depending on it.

## 2. Checks

Run read-only workers in parallel, each given the inventory, load traps, tooling configs, and Criteria. For cross-surface checks, both sides must apply to the same harness and scope; quote both with `file:line`.

- **surface** (one per large surface, or one for small ones): checks Criteria and tooling configs; flags bloat (root or startup load over ~200 lines), vague rules, non-obvious rules lacking a reason, and duplicates.
- **tension**: hard contradictions across surfaces and observed harness behaviour (two rules that can't both be followed in the same situation — not style or specificity).
- **soft-tension**: cross-scope pulls (global, repo, nested, skills, memory, harness defaults) pushing an agent in opposite directions without strictly contradicting (e.g. "minimal diffs" vs "refactor messy code you touch"); must name a concrete coding scenario.
- **stale**: verify commands, paths, stack, deployment, and tests against the repo. Prefer reading configs over running commands; never change state or run untrusted scripts.
- **is-vs-should**: instructions and linked docs blurring *how it is* with *how new code should be written*. Two steps: (1) extract descriptive vs prescriptive claims before reading code and flag mixed passages; (2) verify against the repo for unstated legacy, aspirational fiction, or unmarked coexistence of old and new patterns.
- **memory-handoff**: checks memory, skills, subagent prompts, handovers, and instructions for one-off corrections/guesses promoted to permanent rules, subagent "telephone game" (summaries instead of raw paths/diffs), implicit human context (dangling references, undefined terms), and anchoring-prone workflows (bundling investigation and fixing without a checkpoint; inspect session logs only if the user agrees).

Workers flag signals worth checking — they lack full context and aren't making the final call. Separate observation from any suggestion, and treat suggestions as tentative (e.g. `remove`/`move`/`rewrite`/`signpost`/`add`, or escalating); leave blank if there's no obvious change or multiple directions. Each returns: severity (`blocker` = breaks execution or silently drops critical rules; `major` = causes wrong behaviour in a routine task; `minor` = wording drift, non-breaking inconsistency, or edge case), confidence (`high`/`medium`/`low`), `file:line`, observation + evidence quote, and optional tentative suggestion, plus what wasn't checked. Returning "no findings" is expected on clean files — don't pad.

## 3. Critic

Run one fresh read-only `critic` worker with the inventory, load traps, and verbatim check findings (no orchestrator summary or opinion). Its job is evidence-gathering, not winning a debate: check each finding (including load traps) against surrounding file context, configs, and harness rules for concrete counter-evidence — e.g. already handled, a capable agent wouldn't fail in a normal task, an unverified/stale harness claim, or a suggested change adding more bloat than value. Cite exact `file:line` and quotes, don't speculate on unstated intent, note what wasn't checked, and state whether the counter-evidence weakens or refutes the finding (no final verdict).

## 4. Report

Deduplicate and merge findings, verify contested claims against the raw files (and verify any harness-behaviour claim `critic` flags as unverified, or drop it), and discount unsupported rhetoric from either side. Spot-check cited locations — especially blockers, majors, and contested calls — normalize severities, and downgrade add-only findings except 1-line signposts (resolving `is-vs-should`, shadowing traps, or pointing to a review-only file like `REVIEW.md`). For any finding downgraded or dropped based on `critic`, list both the original severity and the adjusted severity (or `dropped`) along with the reasoning. Output: **Inventory** (surface, path, lines, loaded by, load traps), **Findings** (most severe first, with `dropped` grouped separately), and **Not checked**.

## Criteria

- **Should be in a root file:** 1–2 sentences on project purpose, rough stack/deployment, design principles, dos/don'ts, tooling and test/validation commands, commit rules (if allowed), optional real blind spots (e.g. no deploy logs, context-polluting files, AI comment prefix, logging), and — if a review-only file like `REVIEW.md` exists — a 1-line signpost to read it only when reviewing, not when implementing.
- **Should NOT be in a root file (remove or move):**
  - **Review hints** (distort implementers — e.g. "only add abstractions where sensible" → almost none; "look for abstractions" → everywhere) → move to a review-only file (e.g. `REVIEW.md`) with a 1-line "read when reviewing only, not when implementing" signpost in the root file.
  - Anything enforced by a linter, formatter, hook or type checker.
  - Situation-specific details the agent can work out itself.
  - Subsystem-only details → nested file in that folder.
  - Copies of existing docs → link them.
