# KanjiGPT

Backendless BYOK PWA for personalized WaniKani mnemonics.
See [`doc/2026-12-19_idea.md`](doc/2026-12-19_idea.md) and [`doc/architecture.md`](doc/architecture.md).

## Tooling

- `npm run lint` — Biome lint & format check.
- `npm test` — Playwright E2E suite (mocked APIs).
- **Playwright logs:** Failing tests print browser `console`, `pageerror`, failed HTTP responses, and `window.__debugLog()` to stdout and write screenshots/traces to `test-results/` (`npx playwright show-trace test-results/<dir>/trace.zip`).

## Behavior

- Before implementing, present the main strategies/options and wait for explicit sign-off.
- Questions are not calls to action (except read-only exploration/research) — answer them, and ask when the desired action is unclear.
- Ask only 1 question at a time; an ignored question is never a "yes".
- **Fail fast & loud:** No self-healing, silent fallbacks, or masking errors — surface failures directly.
- **Antigravity workflow:** Work on a feature branch and leave changes uncommitted for review unless asked to commit/push. When pushing, include the staging URL (`https://bjuergens.github.io/KanjiGPT/staging/`) and an ETA for the deploy.
