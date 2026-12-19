---
name: handover
description: Use when handing work to a subagent or sub-session, if the harness's own handover isn't enough (e.g. long results, chaining, cross-harness). Needs a folder that the main session and all workers can read (and write results to).
---

# handover

Workers see nothing of this session. All they get is the handover folder, the workdir and the brief you send them.

## Folder

- Create one per task, where every worker can reach it. For the location, follow AGENTS.md / CLAUDE.md, then project memory; by default use `mktemp -d "${TMPDIR:-/tmp}/aitools.<descr>.XXXXXX"`, where `<descr>` names the task (e.g. `review`, `issue-42`).
- The files only last for this task. Move anything worth keeping somewhere durable.
- Tell the user the path.
- Reuse the folder for every worker on the same task, so later workers can read earlier results.

## Brief

Write the brief as a file in the folder (e.g. `<role>.md`, or `<role>.<n>.md` for repeated rounds), and send the worker its path. Keep the prompt the same for every worker; only the workdir and brief path differ. The brief must stand on its own:

- **Goal**: what must be true when done
- **Scope**: what to touch, what not to
- **Where to work**: branch/worktree, or "read-only" (applies to the workdir, not the handover result file)
- **Rules**: project rules (AGENTS.md / CLAUDE.md) and any rules the user set for this work
- **Inputs**: paths of the other files in the folder to read; mark which are must-read
- **Stop and escalate**: when to stop early and report back (e.g. unclear goal, out-of-scope decision, repeated failures), and to whom.
- **Output**: the result file to write, e.g. `<role>.result.md`

Put long material into extra files in the folder and reference them, instead of inlining it.

## Result

Ask every worker to write its result file and end with the same content as its final message. If a read-only worker has no file-write tool, have it return the result as its final message and save it to the result file yourself:

- **Status**: done / partial / blocked
- **Result**: what was found or changed, with file paths (and line numbers)
- **Open questions**: anything the user or the main session must decide

## Passing on

Hand results to the next worker by path, not as a retold summary. If a worker asks the main session a question, answer it or put it to the user. Don't guess.
