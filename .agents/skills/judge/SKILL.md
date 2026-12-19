---
name: judge
description: 'Use when invoked directly ("/judge"), or when the user asks to judge finished work ("judge the result of X"). Spawns fresh Advocate, Critic, and Judge subagents against raw artifacts. Reports only; edits no workspace files.'
argument-hint: <what to judge, optional if clear from context>
---

# judge

Evaluate finished work with three fresh read-only subagents (Advocate, Critic, Judge). Report only; don't edit workspace files.

## 1. Inputs

Gather and pass **by path or verbatim** (never your own summary, defense, or opinion):
- **Request**: the relevant user messages verbatim.
- **Artifacts**: the finished result and raw sources/diffs/outputs. If unclear, ask one short question first.
- **Session log** *(default when this session did the work)*: if the harness exposes or can export a grepable log (to a temp file outside the workspace), attach its path read-only; otherwise proceed without it. Subagents grep it as needed — never read it in full.

## 2. Advocate & Critic

Run two fresh read-only subagents in parallel with these inputs:
- **Advocate**: strongest verifiable evidence *for* the result and its tradeoffs.
- **Critic**: flaws, blind spots, weak method or workarounds, and intent/scope mismatch.

Tell both: gather evidence to help the Judge decide, not to win a debate. Cite exact evidence (paths/lines, quotes, outputs, log lines), don't speculate on unstated intent, note weak spots and what wasn't checked, and give no verdict.

## 3. Judge

Run a third fresh read-only subagent with these inputs and the verbatim Advocate and Critic outputs. Never judge in the main session.

Verify claims against the raw artifacts and cited log lines, discount unsupported rhetoric, and return:

```
## Verdict
`proceed` / `revise` / `escalate` (needs a human decision or missing info) — <1–2 lines why>
## Key evidence
- For: …
- Against: …
## Challenged & dismissed
- <claim> — <why rejected>
## Not verified
- <gaps or checks still needed>
```

## 4. Report

List the inputs used (including the session log path, or note none was available), then return the Judge's output verbatim.
