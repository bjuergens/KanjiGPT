# Architecture

Lean, backendless BYOK PWA on GitHub Pages (from [`2026-12-19_idea.md`](./2026-12-19_idea.md)).

## Stack

- **Hosting & Build:** GitHub Pages (`/` prod, `/staging/` branch previews) built with Vite 8 (`base: "./"`).
- **APIs (direct from browser, no proxy, no Jisho):** WaniKani API v2 (`subjects`, `assignments`, `review_statistics`, `study_materials`), AniList GraphQL (public username), Tenrai v1 (Jikan-compatible MAL episode titles; Jikan public API shut down 2026-10), OpenRouter / OpenAI-compatible LLM.
- **UI:** Preact JSX (compiled via Vite's built-in Oxc transform) + Plain Modern CSS (`styles.css`).
- **PWA Updates:** `vite.config.js` stamps a deterministic content hash and precache asset list into `dist/sw.js`; `sw.js` waits on install until the user accepts the in-app reload prompt (preserving `localStorage` and `IndexedDB`).
- **Storage:** `localStorage` for keys/settings/personal context; `IndexedDB` for WaniKani & AniList caches.
- **Dev tooling:** Biome (`npm run lint`) + Playwright E2E (`npm test`, mocked APIs against `vite build && vite preview`).
- **Debugging:** In-memory ring buffer (`window.__debugLog()`) with key-redacted "Copy Debug Log" button; Playwright captures `console`, `pageerror`, failed responses, and failure screenshots/traces under `test-results/`.

## Folder Layout

```text
KanjiGPT/
├── index.html            # App shell, manifest link, loads ./app.jsx (strict CSP injected on build)
├── styles.css            # Plain Modern CSS
├── app.jsx               # Preact JSX UI (Settings, Queue, Mnemonic Picker, SW update prompt, toasts)
├── api.js                # WaniKani, AniList, Tenrai, LLM clients
├── storage.js            # localStorage + IndexedDB cache
├── public/
│   ├── manifest.json     # PWA manifest
│   └── sw.js             # Service Worker template (stamped with BUILD_ID & precache list on build)
├── tests/                # Playwright E2E (mocked APIs)
│   ├── fixtures/
│   └── app.spec.js
├── doc/
├── TODO.md
├── AGENTS.md
├── vite.config.js
├── biome.json
├── playwright.config.js
└── package.json          # preact + devDependencies (vite, @biomejs/biome, @playwright/test)
```
