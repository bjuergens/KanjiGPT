# Review Guide

Read only when reviewing, not when implementing. Flagging is separate from judging — a flagged item does not automatically require a change.

## Flag

- **Silent fallbacks:** Added defaults instead of failing fast on missing/invalid params.
- **Added complexity:** Unnecessary abstractions, indirection, inner `try/catch` blocks where letting errors bubble to the top would be fine, or unrequested TypeScript, frameworks, or runtime dependencies (stay lean: plain JS/JSX, Preact, plain CSS).
- **Clutter / low leanness:** Dead code, redundant wrappers, non-idiomatic/hand-rolled plumbing replacing standard JS/Web APIs, verbose boilerplate, or unused config.
- **Scope creep:** Changes beyond what was requested.

## Don't flag

- Flat root layout, plain JS/JSX (no TypeScript), gitignored `package-lock.json`.
- CI redeploys the whole Pages site on every push, so `/staging/` shows whichever branch (or `main`) pushed last — intended.
- Monolithic `app.jsx` and missing storage migrations (tracked in `doc/todo.md`).

## Output

Present obvious suggested changes directly and offer options where the fix is not obvious; estimate the LOC/complexity impact for each and wait for explicit sign-off before editing.
