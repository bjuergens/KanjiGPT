# KanjiGPT

Backendless BYOK PWA on GitHub Pages for personalized WaniKani mnemonics.

## Architecture (as-is)

- **Direct browser APIs (`api.js`):** WaniKani API v2, AniList GraphQL, and Tenrai episodes API (`api.tenrai.org/v1`).
- **Storage & PWA (`storage.js`, `public/sw.js`):** `localStorage` holds keys/settings, `IndexedDB` holds caches. `window.__debugLog()` and "Copy Debug Log" redact API keys.
- **Build & hosting (`vite.config.js`, `.github/workflows/ci.yml`):** Serves from `/` (`main`) and `/staging/` (feature branches) with `base: "./"`. Production builds inject a strict CSP (`script-src 'self'; style-src 'self'`, skipped in `npm run dev`) and stamp `dist/sw.js` with a content hash.

## Reviewing

When reviewing code, read [`REVIEW.md`](REVIEW.md). Never read `REVIEW.md` when implementing to avoid context pollution.

## Tooling

- `npm run lint` — Biome lint & format check.
- `npm test` — Playwright E2E suite (mocked APIs against `vite build && vite preview`).
- **Playwright logs:** Failing tests print browser `console`, `pageerror`, failed HTTP responses, and `window.__debugLog()` to stdout and write screenshots/traces to `test-results/` (`npx playwright show-trace test-results/<dir>/trace.zip`).

## Behavior

- Before implementing, present the main strategies/options, estimate their impact on LOC/complexity, and wait for explicit sign-off.
- Questions are not calls to action (except read-only exploration/research) — answer them, and ask when the desired action is unclear.
- Ask only 1 question at a time; an ignored question is never a "yes".
- **Fail fast & loud:** No self-healing, silent fallbacks, or masking errors — surface failures directly.
- Leave changes uncommitted unless explicitly asked to commit or push.
- **Antigravity workflow:** Work on a feature branch. When pushing, include the staging URL (`https://bjuergens.github.io/KanjiGPT/staging/`) and an ETA for the deploy.
