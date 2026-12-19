# Architecture

Lean, backendless BYOK PWA on GitHub Pages (from [`2026-12-19_idea.md`](./2026-12-19_idea.md)).

## Stack

- **Hosting:** GitHub Pages from repo root (zero build).
- **APIs (direct from browser, no proxy, no Jisho):** WaniKani API v2 (`subjects`, `assignments`, `review_statistics`, `study_materials`), AniList GraphQL (public username), OpenRouter / OpenAI-compatible LLM.
- **UI:** Plain JS ES modules + Preact & `htm` (via CDN initially) + Plain Modern CSS (`styles.css`).
- **Storage:** `localStorage` for keys/settings/personal context; `IndexedDB` for WaniKani & AniList caches.
- **Dev tooling:** Biome (`npm run lint`) + Playwright E2E (`npm test`, mocked APIs).
- **Debugging:** In-memory ring buffer (`window.__debugLog()`) with key-redacted "Copy Debug Log" button; Playwright captures `console`, `pageerror`, failed responses, and failure screenshots/traces under `test-results/`.

## Folder Layout

```text
KanjiGPT/
├── index.html            # App shell, manifest link, loads ./app.js
├── styles.css            # Plain Modern CSS
├── manifest.json         # PWA manifest
├── sw.js                 # Minimal Service Worker
├── app.js                # Preact + htm UI (Settings, Queue, Mnemonic Picker)
├── api.js                # WaniKani, AniList, LLM clients
├── storage.js            # localStorage + IndexedDB cache
├── tests/                # Playwright E2E (mocked APIs)
│   ├── fixtures/
│   └── app.spec.js
├── doc/
├── AGENTS.md
├── biome.json
├── playwright.config.js
└── package.json          # Dev-only: @biomejs/biome, @playwright/test
```
