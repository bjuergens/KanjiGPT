# TODO

- Split `app.jsx` into smaller component/hook modules (Settings, Queue, Mnemonic Picker, SW update hook).
- Add data migrations / backwards-compatibility handling for `localStorage` settings (`kanjigpt.settings.v1`) and `IndexedDB` caches (`kanjigpt-cache`) when schemas change.
- Cache invalidation / incremental refresh for synced anime metadata (currently cached permanently until manually reset).
- Word-stem / fuzzy / reading-based matching for shows, characters, and episodes (currently plain substring match).
- Per-match AI mnemonic generation (`✨` button on individual shows/characters/episodes to generate a mnemonic focused on that specific match).
- On-demand AI ranking for Media Matches (LLM ranks matches by mnemonic suitability with a 1-line hook hint and adds an `AI Pick` sort mode).
