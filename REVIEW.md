# Review Guide

Read only when reviewing, not when implementing. Flagging is separate from judging — a flagged item does not automatically require a change.

## Flag

- **Silent fallbacks:** Added defaults instead of failing fast on missing/invalid params.
- **Added complexity:** Unnecessary abstractions, indirection, or unrequested TypeScript, frameworks, or runtime dependencies (stay lean: plain JS/JSX, Preact, plain CSS).
- **Clutter / low leanness:** Dead code, redundant wrappers, verbose boilerplate, or unused config.
- **Scope creep:** Changes beyond what was requested.

## Don't flag

- Flat root layout, plain JS/JSX (no TypeScript), gitignored `package-lock.json`.
- Monolithic `app.jsx` and missing storage migrations (tracked in `doc/todo.md`).
