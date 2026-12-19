---
name: brainstorm
description: 'Use when asked to brainstorm, or research different strategies or options. Researches with subagents and reports rated directions and dismissed ideas (code or general). Changes nothing.'
argument-hint: <topic or goal>
---

# brainstorm

Research a topic with subagents, then list the options. Don't implement anything or write project files.

## 1. Frame

Draft the goal, constraints and assumptions neutrally (no preferred direction) in a few lines. If one unknown would change the answer a lot, ask the user (max 2 questions).

## 2. Research

Run in parallel, each with the frame:

- **prior art**: what others do for this goal (forums, communities, projects, issues, etc).
- **specs**: the official docs and interfaces that matter.
- **local** *(optional, read-only)*: if relevant local context exists here, what we already have, tried, or decided (repo code/patterns, local files, memory, connected tools).

Then run with the frame and their verbatim findings:

- **critic**: evidence-gathering, not winning a debate — risks for each direction (known bugs, deprecations, lock-in, blind spots). Per risk: source, how common, workaround if any.

Each returns: findings with source links/paths and dates, sources it couldn't access and why, what it didn't cover. No verdicts.

Judge yourself: dismiss only for a sourced dealbreaker that applies here; otherwise lower the rating and name the risk.

## 3. Report

```
## Goal & assumptions
## Research
- Found: …
- Couldn't access: <source> — <reason>
- Blind spots: …
## Directions
### <name> — likely ✅ / maybe ⚠️ / unlikely ❌
<2–3 lines: what, why it fits or not, tradeoffs>
## Dismissed
- <name> — <why + source>
## Next step
<1–2 assumptions to confirm, or which direction to dig into>
```

Best fit first, up to 7 directions — don't pad (include `unlikely` if an assumption change would flip it; put dead-ends under Dismissed). If more were found, say how many were left out. Mark claims without a source as `(no source)`.
