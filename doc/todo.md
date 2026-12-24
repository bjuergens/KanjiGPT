# TODO

- Split `app.jsx` into smaller component/hook modules (Settings, Queue, Mnemonic Picker, SW update hook).
- Add data migrations / backwards-compatibility handling for `localStorage` settings (`kanjigpt.settings.v1`) and `IndexedDB` caches (`kanjigpt-cache`) when schemas change.
- Cache invalidation / incremental refresh for synced anime metadata (currently cached permanently until manually reset).
- Word-stem / fuzzy / reading-based matching for shows, characters, and episodes (currently plain substring match).
- Per-match AI mnemonic generation (`✨` button on individual shows/characters/episodes to generate a mnemonic focused on that specific match).
- On-demand AI ranking for Media Matches (LLM ranks matches by mnemonic suitability with a 1-line hook hint and adds an `AI Pick` sort mode).
- Reconsider WaniKani fetch caps: `wkPaginate` `maxPages` and the 200-ID limit on `/subjects?ids=` now throw instead of truncating; chunk requests / paginate fully for large accounts.
- Find WaniKani's real study-note length limit (and what Smouldering Durtles shows cleanly); `NOTE_LIMIT` (420, `api.js`) is a guess.
- Small cleanups: drop redundant `b.score ?? 0` (`api.js` media sort), `perPage: Math.max(10, selected.length)` (batch never exceeds 10), the `{ batchSize: 10 }` that repeats the default in `app.jsx`, and decide whether `importSettingsJson` should reject (not silently drop) non-string values.
- `vite.config.js` SW stamping: assert `__BUILD_ID__` and `/*__PRECACHE_ASSETS__*/ []` placeholders were found instead of a silent no-op `.replace`.
- Document (or drop) `http://localhost:* http://127.0.0.1:*` in the production CSP `connect-src` (presumably for local LLM endpoints).
