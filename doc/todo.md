# TODO

- Split `app.jsx` into smaller component/hook modules (Settings, Queue, Mnemonic Picker, SW update hook).
- Add data migrations / backwards-compatibility handling for `localStorage` settings (`kanjigpt.settings.v1`) and `IndexedDB` caches (`kanjigpt-cache`) when schemas change.
- Cache invalidation / incremental refresh for synced anime metadata (currently cached permanently until manually reset).
- Word-stem / fuzzy / reading-based matching for shows, characters, and episodes (currently plain substring match).
